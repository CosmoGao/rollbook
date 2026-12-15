const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const distDir = path.join(__dirname, 'dist');
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

function parseRgb(str) {
  const m = String(str).match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  if (!m) throw new Error('Unable to parse RGB: ' + str);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function relativeLuminance([r, g, b]) {
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(parseRgb(fg));
  const l2 = relativeLuminance(parseRgb(bg));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('Phase 1B 核心业务视图专项回归：表头字阶、待处理间距、Danger Zone、详情溢出菜单、浅深多视口零溢出', async () => {
  const browser = await chromium.launch({ headless: true });
  const shotDir = process.env.ROLLBOOK_PHASE1B_SHOTS;
  try {
    const site = {
      id: 'location:bj',
      type: 'location',
      name: '北京宅机房',
      status: '在用',
      rev: 1,
      kind: '站点',
      fields: { kind: '站点', city: '北京', description: '核心家庭网络与虚拟化宿主机' },
    };
    const rack = {
      id: 'location:rack',
      type: 'location',
      name: '12U 机柜 A',
      status: '在用',
      rev: 1,
      kind: '机柜',
      fields: { kind: '机柜', parent_id: 'location:bj' },
    };
    const host1 = {
      id: 'host:pve-01',
      type: 'host',
      name: 'Proxmox VE 主节点',
      status: '在用',
      rev: 3,
      kind: '物理机',
      site_id: 'location:bj',
      site_name: '北京宅机房',
      primary_ip: '10.10.0.10',
      fields: { kind: '物理机', model: 'MS-01', location_id: 'location:rack', mgmt_url: 'https://pve.example.invalid:8006' },
    };
    const host2 = {
      id: 'host:vm-apps',
      type: 'host',
      name: 'Docker 应用机',
      status: '在用',
      rev: 2,
      kind: '虚拟机',
      site_id: 'location:bj',
      site_name: '北京宅机房',
      primary_ip: '10.10.0.21',
      fields: { kind: '虚拟机', location_id: 'location:rack', parent_host_id: 'host:pve-01' },
    };
    const svc = {
      id: 'service:immich',
      type: 'service',
      name: 'Immich 相册',
      status: '在用',
      rev: 2,
      site_id: 'location:bj',
      site_name: '北京宅机房',
      primary_ip: '10.10.0.21',
      fields: { host_id: 'host:vm-apps', deploy_method: 'docker-compose', config_path: '/srv/immich' },
    };
    const net = {
      id: 'network:lan',
      type: 'network',
      name: '核心内网段',
      status: '在用',
      rev: 1,
      site_id: 'location:bj',
      site_name: '北京宅机房',
      fields: { cidr: '10.10.0.0/24', gateway: '10.10.0.1', location_id: 'location:bj' },
    };
    const uplink = {
      id: 'uplink:ct',
      type: 'uplink',
      name: '电信千兆宽带',
      status: '在用',
      rev: 1,
      fields: { location_id: 'location:bj', public_ipv4: '动态公网', public_ipv4_addr: '203.0.113.42' },
    };
    const ip1 = { id: 'ip:10', type: 'ip', name: '10.10.0.10', status: '在用', fields: { host_id: 'host:pve-01', address: '10.10.0.10' } };
    const ip2 = { id: 'ip:21', type: 'ip', name: '10.10.0.21', status: '在用', fields: { host_id: 'host:vm-apps', address: '10.10.0.21' } };
    const browseItems = [site, rack, host1, host2, svc, net, uplink, ip1, ip2];
    const changes = [
      {
        id: 'change:1',
        created_at: '2026-12-15T01:30:00Z',
        fields: {
          action: 'update',
          object_id: 'host:pve-01',
          object_type: 'host',
          actor_key_name: 'ops-agent',
          reason: '升级 PVE 内核版本',
          base_object: { name: 'Proxmox VE 主节点' },
        },
      },
      {
        id: 'change:2',
        created_at: '2026-12-14T22:10:00Z',
        fields: {
          action: 'create',
          object_id: 'service:immich',
          object_type: 'service',
          actor: 'owner',
          reason: '新部署家庭相册',
        },
      },
    ];
    const contexts = [
      {
        id: 'ctx:1',
        created_at: '2026-12-15T02:00:00Z',
        source: 'agent',
        fields: { key: 'network-policy', scope: '全局', owner: 'ops-agent', body_md: '内网段固定使用 `10.10.0.0/24`。' },
      },
    ];
    const outdated = [
      { id: 'service:immich', type: 'service', name: 'Immich 相册', fields: { current_version: 'v1.124.0', latest_version: 'v1.129.0' } },
      { id: 'service:vault', type: 'service', name: 'Vaultwarden', fields: { current_version: '1.32.0', latest_version: '1.33.2' } },
    ];
    const searchHits = [
      {
        id: 'host:vm-apps',
        type: 'host',
        name: 'Docker 应用机',
        status: '在用',
        site_name: '北京宅机房',
        primary_ip: '10.10.0.21',
        services: ['Immich 相册'],
        kind: '虚拟机',
      },
      {
        id: 'service:immich',
        type: 'service',
        name: 'Immich 相册',
        status: '在用',
        site_name: '北京宅机房',
        host_name: 'Docker 应用机',
        primary_ip: '10.10.0.21',
        endpoints: ['https://photos.example.invalid'],
      },
      {
        id: 'network:lan',
        type: 'network',
        name: '核心内网段',
        status: '在用',
        site_name: '北京宅机房',
      },
    ];

    async function routeMock(page) {
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: async (value) => { window.__copied = value; } },
        })
      );
      await page.route('http://rollbook.test/**', (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const p = decodeURIComponent(url.pathname);
        if (!p.startsWith('/api/')) {
          const target = path.extname(p) ? p : '/index.html';
          const file = path.resolve(distDir, '.' + target);
          if (!file.startsWith(distDir + path.sep) || !fs.existsSync(file)) {
            return route.fulfill({ status: 404, body: '' });
          }
          return route.fulfill({ contentType: mime[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
        }
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (p === '/api/auth/session') return json({ login: 'owner', identity_type: 'local', can_change_password: true });
        if (p === '/api/auth/profile') return json({ email: 'owner@example.invalid', feishu_enabled: true, feishu_bound: false, local_session: true });
        if (p === '/api/config') return json({ http_risk: false, login_methods: { local: true } });
        if (p === '/api/version') return json({ version: 'v0.14.0', commit: '95b167f' });
        if (p === '/api/browse') return json(browseItems.filter((x) => x.type === url.searchParams.get('type')));
        if (p === '/api/changes') return json(url.searchParams.get('state') === '待确认' ? [] : changes);
        if (p === '/api/contexts') return json(contexts);
        if (p === '/api/assets/unverified') return json([host1]);
        if (p === '/api/versions/outdated') return json(outdated);
        if (p === '/api/versions/alerts') return json({ enabled: true, webhook_url: 'https://open.feishu.cn/open-apis/bot/v2/hook/demo', format: 'feishu' });
        if (p === '/api/keys') return json([{ id: 'key:1', name: 'claude-ops', level: 'propose', issuer_name: 'owner', note: '巡检与提议', created_at: '2026-12-15T01:00:00Z' }]);
        if (p === '/api/search') return json(searchHits);
        if (p === '/api/auth/settings') {
          return json({
            local_enabled: true,
            providers: ['ldap', 'oidc', 'feishu'].map((kind) => ({ kind, enabled: false, source: 'page', shadowed: false, config: {}, secret_configured: false })),
          });
        }
        if (p === '/api/auth/settings/identities') return json({ users: [{ login: 'owner', enabled: true, has_local_password: true, email: 'owner@example.invalid' }], bindings: [] });
        if (p === '/api/auth/settings/audit') return json({ page: 1, entries: [] });
        if (p === '/api/backup/files' || p === '/api/backup/imports') return json([]);
        if (p.startsWith('/api/assets/') && p.endsWith('/detail')) {
          const id = p.slice('/api/assets/'.length, -'/detail'.length);
          return json({ object: browseItems.find((x) => x.id === id) || host1, notes: [], credentials: [], changes, referenced_by: [] });
        }
        if (p.startsWith('/api/assets/')) {
          const id = p.slice('/api/assets/'.length);
          return json(browseItems.find((x) => x.id === id) || host1);
        }
        if (p === '/api/hosts/host:pve-01/inventory') return json({ hosts: ['host:vm-apps'], services: [], ips: ['ip:10'] });
        if (p === '/api/hosts/host:pve-01/impact') return json({ root: host1, hosts: [{ object: host2 }], services: [{ object: svc }], endpoints: [] });
        if (p === '/api/hosts/host:pve-01/topology') return json({ nodes: ['host:pve-01', 'host:vm-apps'], details: [{ id: 'host:pve-01', name: host1.name, type: 'host' }, { id: 'host:vm-apps', name: host2.name, type: 'host' }], edges: [{ from: 'host:pve-01', to: 'host:vm-apps', kind: '父主机' }] });
        if (p === '/api/services/service:immich') return json({ host: host2, endpoints: [], dependencies: [] });
        if (p === '/api/services/service:immich/impact') return json({ root: svc, hosts: [], services: [], endpoints: [] });
        return json([]);
      });
    }

    const snap = async (page, name) => {
      if (!shotDir) return;
      fs.mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: path.join(shotDir, `${name}.png`), animations: 'disabled' });
    };

    // 1. 1440x900 浅/深主题专项检查 + 截图
    for (const theme of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', colorScheme: theme });
      page.setDefaultTimeout(8000);
      await page.addInitScript((v) => localStorage.setItem('rollbook.theme', v), theme);
      await routeMock(page);

      // 总览
      await page.goto('http://rollbook.test/');
      await page.locator('.overview-site').first().waitFor();
      assert.equal(await page.locator('.overview-search').count(), 0);
      assert.equal(await page.locator('.overview-shortcuts').count(), 0);
      assert.equal((await page.locator('#content').innerText()).includes('\u3000'), false);
      await snap(page, `overview-1440-${theme}`);

      // 资产列表表头 12px / 600、正文 14px / 22px + Tab 计数 + IP 复制
      await page.goto('http://rollbook.test/assets/hosts');
      await page.getByRole('group', { name: '主机视图' }).getByRole('button', { name: '列表' }).click();
      await page.locator('.catalog-table tbody tr').first().waitFor();
      const tableTypo = await page.locator('.catalog-table').evaluate((table) => {
        const th = getComputedStyle(table.querySelector('th'));
        const td = getComputedStyle(table.querySelector('td'));
        return {
          thSize: parseFloat(th.fontSize),
          thWeight: Number(th.fontWeight),
          tdSize: parseFloat(td.fontSize),
          tdLine: parseFloat(td.lineHeight),
        };
      });
      assert.equal(tableTypo.thSize, 12, JSON.stringify(tableTypo));
      assert.ok(tableTypo.thWeight >= 600, JSON.stringify(tableTypo));
      assert.equal(tableTypo.tdSize, 14, JSON.stringify(tableTypo));
      assert.equal(tableTypo.tdLine, 22, JSON.stringify(tableTypo));
      await snap(page, `assets-list-1440-${theme}`);

      // 主机导轨树 + 复制 IP 不折叠节点
      await page.getByRole('group', { name: '主机视图' }).getByRole('button', { name: '树' }).click();
      await page.locator('.tree-node').first().waitFor();
      assert.equal(await page.locator('.tree-node').first().evaluate((el) => el.open), true);
      await page.locator('.tree-node').first().locator('> summary').hover();
      const treeCopyBtn = page.locator('.tree-node').first().locator('> summary').getByRole('button', { name: '复制 10.10.0.10' });
      await treeCopyBtn.click();
      assert.equal(await page.evaluate(() => window.__copied), '10.10.0.10');
      assert.equal(await page.locator('.tree-node').first().evaluate((el) => el.open), true);
      await snap(page, `assets-tree-1440-${theme}`);

      // 资产详情页：页头类型+状态徽标、等宽 ID 复制、更多溢出菜单键盘可达且不越界
      await page.locator('.tree-title').first().click();
      await page.locator('.detail-title-row .status-badge').waitFor();
      await page.locator('.detail-id-row button').click();
      assert.equal(await page.evaluate(() => window.__copied), 'host:pve-01');
      assert.equal(await page.locator('.detail-actions button', { hasText: '删除' }).count(), 0);
      const moreBtn = page.getByRole('button', { name: '更多操作' });
      await moreBtn.focus();
      await page.keyboard.press('ArrowDown');
      await page.locator('.detail-more-popover').waitFor({ state: 'visible' });
      const desktopPopoverBox = await page.locator('.detail-more-popover').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, overflow: document.documentElement.scrollWidth - innerWidth };
      });
      assert.ok(desktopPopoverBox.left >= 8 && desktopPopoverBox.right <= 1440 - 8, JSON.stringify(desktopPopoverBox));
      assert.ok(desktopPopoverBox.overflow <= 0, JSON.stringify(desktopPopoverBox));
      assert.equal(await page.locator('.detail-more-popover .dropdown-item-danger').innerText(), '删除');
      await snap(page, `detail-1440-${theme}`);
      await page.keyboard.press('Escape');
      await page.locator('.detail-more-popover').waitFor({ state: 'detached' });

      // 全局搜索：等宽网格 + 类型筛选芯片
      await page.goto('http://rollbook.test/search');
      await page.locator('.search-box input').fill('10.10');
      await page.locator('.search-box button[type="submit"]').click();
      await page.locator('.search-answer').nth(1).waitFor();
      await snap(page, `search-1440-${theme}`);

      // Agent 接入：Client Tab 切换器 + Key 元信息行保持 flex 间距（不被 .row-main small 覆盖）
      await page.goto('http://rollbook.test/agent');
      await page.locator('.agent-client-tabs').waitFor();
      await page.locator('.key-meta-line').first().waitFor();
      const keyMetaStyles = await page.locator('.key-meta-line').evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          return { display: s.display, columnGap: s.columnGap };
        })
      );
      assert.ok(keyMetaStyles.length >= 2, JSON.stringify(keyMetaStyles));
      for (const s of keyMetaStyles) {
        assert.equal(s.display, 'flex', `key-meta-line 应为 flex: ${JSON.stringify(s)}`);
        assert.equal(s.columnGap, '6px', `key-meta-line 间距应为 6px: ${JSON.stringify(s)}`);
      }
      await snap(page, `agent-1440-${theme}`);

      // 变更与上下文：Tab 联动 + 卡片化变更列表 + 元信息行 flex 间距（变更页 + 共享上下文页）
      await page.goto('http://rollbook.test/changes');
      await page.locator('.audit-list-card').waitFor();
      const changeMetaStyles = await page.locator('.audit-change-meta').evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          return { display: s.display, columnGap: s.columnGap };
        })
      );
      assert.ok(changeMetaStyles.length >= 1, JSON.stringify(changeMetaStyles));
      for (const s of changeMetaStyles) {
        assert.equal(s.display, 'flex', `changes audit-change-meta 应为 flex: ${JSON.stringify(s)}`);
        assert.equal(s.columnGap, '6px', `changes audit-change-meta 间距应为 6px: ${JSON.stringify(s)}`);
      }
      await snap(page, `changes-1440-${theme}`);

      await page.getByRole('tab', { name: '共享上下文' }).click();
      await page.locator('.audit-context-card .audit-change-meta').first().waitFor();
      const contextMetaStyles = await page.locator('.audit-context-card .audit-change-meta').evaluateAll((els) =>
        els.map((el) => {
          const s = getComputedStyle(el);
          return { display: s.display, columnGap: s.columnGap };
        })
      );
      assert.ok(contextMetaStyles.length >= 1, JSON.stringify(contextMetaStyles));
      for (const s of contextMetaStyles) {
        assert.equal(s.display, 'flex', `contexts audit-change-meta 应为 flex: ${JSON.stringify(s)}`);
        assert.equal(s.columnGap, '6px', `contexts audit-change-meta 间距应为 6px: ${JSON.stringify(s)}`);
      }
      await snap(page, `contexts-1440-${theme}`);

      // 待处理「有新版本」：上方服务卡片 .grid 与下方 Webhook .section 垂直间距 >= 16px
      await page.goto('http://rollbook.test/pending?tab=outdated');
      await page.locator('.pending-outdated-grid').waitFor();
      await page.locator('.webhook-alert-form').waitFor();
      const pendingGap = await page.evaluate(() => {
        const grid = document.querySelector('.pending-outdated-grid').getBoundingClientRect();
        const section = document.querySelector('.webhook-alert-form').closest('section.section').getBoundingClientRect();
        return section.top - grid.bottom;
      });
      assert.ok(pendingGap >= 16, `待处理有新版本网格与 Webhook 提醒间距不足: ${pendingGap}px`);
      await snap(page, `pending-outdated-1440-${theme}`);

      // 个人设置 Danger Zone：danger-subtle 底色 + 文字对比度 >= 4.5:1
      await page.goto('http://rollbook.test/settings/personal');
      await page.locator('.settings-danger-zone').waitFor();
      const dangerMetrics = await page.locator('.settings-danger-zone').evaluate((el) => {
        const s = getComputedStyle(el);
        const p = getComputedStyle(el.querySelector('p'));
        return { bg: s.backgroundColor, borderColor: s.borderTopColor, textColor: p.color };
      });
      assert.notEqual(dangerMetrics.bg, 'rgba(0, 0, 0, 0)');
      const dangerContrast = contrastRatio(dangerMetrics.textColor, dangerMetrics.bg);
      assert.ok(dangerContrast >= 4.5, `Danger Zone 文字对比度不足 (${theme}): ${dangerContrast.toFixed(2)} ${JSON.stringify(dangerMetrics)}`);
      await snap(page, `personal-settings-1440-${theme}`);

      await page.close();
    }

    // 2. 1024 / 768 / 390 / 320 浅/深视口零横滚矩阵验证
    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      for (const theme of ['light', 'dark']) {
        const page = await browser.newPage({ viewport, locale: 'zh-CN', colorScheme: theme });
        page.setDefaultTimeout(8000);
        await page.addInitScript((v) => localStorage.setItem('rollbook.theme', v), theme);
        await routeMock(page);
        for (const [route, tag] of [
          ['/', 'overview'],
          ['/assets/hosts', 'assets-hosts'],
          ['/search', 'search'],
          ['/agent', 'agent'],
          ['/changes', 'changes'],
          ['/pending?tab=outdated', 'pending-outdated'],
          ['/settings', 'settings'],
          ['/settings/personal', 'personal'],
        ]) {
          await page.goto('http://rollbook.test' + route);
          await page.locator('#content h1').first().waitFor();
          if (route === '/assets/hosts') {
            await page.getByRole('group', { name: '主机视图' }).getByRole('button', { name: '列表' }).click();
            await page.locator('.catalog-table tbody tr').first().waitFor();
            if (viewport.width <= 767) {
              const tdSize = await page.locator('.catalog-table tbody tr td').first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
              assert.equal(tdSize, 16, `窄屏表格正文应为 16px (${viewport.width})`);
            }
          }
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          assert.ok(overflow <= 0, `页面横向溢出 ${route} @ ${viewport.width}x${viewport.height} (${theme}): +${overflow}px`);
          if (viewport.width === 390 && (tag === 'overview' || tag === 'assets-hosts' || tag === 'agent' || tag === 'changes')) {
            await snap(page, `${tag}-390-${theme}`);
          }
        }

        // 详情页页头紧凑高度 + 「更多」溢出菜单动态碰撞定位（覆盖主机 4 按钮与非主机服务 2 按钮）
        const verifyDetail = async (listRoute, clickTarget, shotPrefix) => {
          await page.goto('http://rollbook.test' + listRoute);
          await clickTarget();
          await page.locator('.detail-header-main').waitFor();
          const headerMetrics = await page.evaluate(() => {
            const main = document.querySelector('.detail-header-main');
            const actions = document.querySelector('.detail-actions');
            const mainRect = main.getBoundingClientRect();
            const actionsRect = actions.getBoundingClientRect();
            return {
              flexBasis: getComputedStyle(main).flexBasis,
              mainHeight: mainRect.height,
              verticalGap: actionsRect.top - mainRect.bottom,
              overflow: document.documentElement.scrollWidth - innerWidth,
            };
          });
          assert.ok(headerMetrics.overflow <= 0, `详情页横向溢出 ${shotPrefix} @ ${viewport.width} (${theme}): ${JSON.stringify(headerMetrics)}`);
          if (viewport.width <= 767) {
            assert.equal(headerMetrics.flexBasis, 'auto', `窄屏 .detail-header-main flex-basis 应为 auto: ${JSON.stringify(headerMetrics)}`);
            assert.ok(headerMetrics.mainHeight < 220, `窄屏 .detail-header-main 高度异常空白: ${JSON.stringify(headerMetrics)}`);
            assert.ok(headerMetrics.verticalGap <= 24, `窄屏页头与操作栏间距过大: ${JSON.stringify(headerMetrics)}`);
          }
          await page.getByRole('button', { name: '更多操作' }).click();
          await page.locator('.detail-more-popover').waitFor({ state: 'visible' });
          const popoverMetrics = await page.locator('.detail-more-popover').evaluate((el) => {
            const r = el.getBoundingClientRect();
            return {
              left: r.left,
              right: r.right,
              width: r.width,
              viewportWidth: innerWidth,
              overflow: document.documentElement.scrollWidth - innerWidth,
            };
          });
          assert.ok(
            popoverMetrics.left >= 8 && popoverMetrics.right <= viewport.width - 8,
            `更多菜单越界 ${shotPrefix} @ ${viewport.width} (${theme}): ${JSON.stringify(popoverMetrics)}`
          );
          assert.ok(
            popoverMetrics.overflow <= 0,
            `打开更多菜单后触发横向滚动 ${shotPrefix} @ ${viewport.width} (${theme}): ${JSON.stringify(popoverMetrics)}`
          );
          if ((viewport.width === 390 || viewport.width === 320) && (shotPrefix === 'detail-more-host' || theme === 'light')) {
            await snap(page, `${shotPrefix}-${viewport.width}-${theme}`);
          }
          await page.keyboard.press('Escape');
          await page.locator('.detail-more-popover').waitFor({ state: 'detached' });
        };

        await verifyDetail(
          '/assets/hosts',
          async () => {
            await page.locator('.tree-title').first().waitFor();
            await page.locator('.tree-title').first().click();
          },
          'detail-more-host'
        );
        await verifyDetail(
          '/assets/services',
          async () => {
            await page.locator('.catalog-table tbody tr').first().waitFor();
            await page.locator('.catalog-table tbody tr').first().click();
          },
          'detail-more-service'
        );

        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
});
