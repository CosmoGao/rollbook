const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { installBundle } = require('./browser.bundle.cjs');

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

test('静态门禁：已删除 base.css、0 处 !important、0 处原生 confirm/prompt、断点收口至标准两档', () => {
  const srcDir = path.join(__dirname, 'src');
  assert.equal(fs.existsSync(path.join(srcDir, 'base.css')), false, 'web/src/base.css 应已删除');

  const cssFiles = [
    path.join(srcDir, 'style.css'),
    ...fs
      .readdirSync(path.join(srcDir, 'styles'))
      .filter((name) => name.endsWith('.css'))
      .map((name) => path.join(srcDir, 'styles', name)),
  ];
  assert.ok(cssFiles.length >= 6, '应包含 style.css 与 5 个模块样式文件');

  const allowedMedia = new Set([
    '(max-width: 1199px)',
    '(max-width: 767px)',
    '(pointer: coarse)',
    '(forced-colors: active)',
    '(prefers-reduced-motion: reduce)',
  ]);

  for (const file of cssFiles) {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(text.includes('!important'), false, `${path.basename(file)} 不得包含 !important`);
    for (const match of text.matchAll(/@media\s+([^{]+)\{/g)) {
      const query = match[1].trim().replace(/\s+/g, ' ');
      assert.ok(allowedMedia.has(query), `${path.basename(file)} 含非标准媒体查询: ${query}`);
    }
  }

  function walk(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) out.push(full);
    }
    return out;
  }

  for (const file of walk(srcDir)) {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(
      /(?:^|[^\w.])(?:window\.)?(?:confirm|prompt)\s*\(/.test(text),
      false,
      `${path.relative(srcDir, file)} 不得调用原生 confirm/prompt`
    );
  }
});

test('Phase 1A P0 专项实机回归：暗色链接对比度、ReactFlow Controls、危险按钮、Webhook 表单、390/320 两行顶栏与翻译补全', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const site = { id: 'location:bj', type: 'location', name: '北京宅机房', status: '在用', rev: 1, fields: { kind: '站点', city: '北京' } };
    const host = { id: 'host:pve', type: 'host', name: 'PVE 主节点', status: '在用', rev: 1, site_id: 'location:bj', site_name: '北京宅机房', primary_ip: '10.10.0.10', fields: { kind: '物理机', location_id: 'location:bj', mgmt_url: 'https://pve.example.invalid' } };
    const vm = { id: 'host:vm1', type: 'host', name: 'Docker 应用机', status: '在用', rev: 1, site_id: 'location:bj', site_name: '北京宅机房', fields: { kind: '虚拟机', location_id: 'location:bj', parent_host_id: 'host:pve' } };
    const svc = { id: 'service:immich', type: 'service', name: 'Immich 相册', status: '在用', rev: 1, site_id: 'location:bj', site_name: '北京宅机房', fields: { host_id: 'host:vm1', deploy_method: 'docker-compose', config_path: '/srv/immich' } };
    let proposals = [{ id: 'change:1', type: 'change', name: '提议 1', fields: { object_type: 'host', object_id: 'host:pve', action: 'update', actor: 'agent', reason: '巡检', diff_json: '{"name":"PVE 主节点"}' } }];
    const changes = [{ id: 'change:log1', created_at: '2026-12-15T01:30:00Z', fields: { action: 'update', object_id: 'host:pve', object_type: 'host', actor_key_name: 'bot-1', reason: '常规更新' } }];
    const keys = [{ id: 'key:1', name: 'agent-reader', level: 'read', issuer_name: 'owner', note: '只读巡检', created_at: '2026-12-15T01:30:00Z' }];
    const backups = [{ name: 'daily-2026-12-15.yaml', kind: 'daily', created_at: '2026-12-15T01:30:00Z', size: 12288 }];
    const searchHits = [
      { id: 'network:lan', type: 'network', name: '内网主网段', status: '在用', site_name: '北京宅机房' },
      { id: 'uplink:ct', type: 'uplink', name: '电信千兆', status: '在用', site_name: '北京宅机房' },
      { id: 'credential:vault', type: 'credential', name: 'PVE 管理凭据', status: '在用' },
      { id: 'note:ops', type: 'note', name: '机柜布线笔记', status: '停用' },
    ];

    async function routeMock(page, signedIn = true) {
      await page.route('http://rollbook.test/**', (route) => {
        const req = route.request();
        const url = new URL(req.url());
        const p = decodeURIComponent(url.pathname);
        if (p.startsWith('/assets/') && fs.existsSync(path.join(__dirname, 'dist', p))) {
          return route.fallback();
        }
        if (!p.startsWith('/api/')) {
          return route.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, 'dist', 'index.html')) });
        }
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        if (p === '/api/auth/session') return signedIn ? json({ login: 'owner', identity_type: 'local', can_change_password: true }) : json({}, 401);
        if (p === '/api/auth/profile') return json({ email: 'owner@example.invalid', feishu_enabled: true, feishu_bound: false, local_session: true });
        if (p === '/api/config') return json({ http_risk: false, login_methods: { local: true, ldap: false, oidc: false, feishu: false } });
        if (p === '/api/version') return json({ version: 'v0.14.0', commit: 'd5991e1' });
        if (p === '/api/browse') {
          const t = url.searchParams.get('type');
          return json([site, host, vm, svc].filter((x) => x.type === t));
        }
        if (p === '/api/changes' && req.method() === 'GET') return json(url.searchParams.get('state') === '待确认' ? proposals : changes);
        if (p === '/api/changes/change:1/approve' && req.method() === 'POST') {
          proposals = [];
          return json({ ok: true });
        }
        if (p === '/api/assets/unverified') return json([]);
        if (p === '/api/versions/outdated') return json([]);
        if (p === '/api/versions/alerts') return json({ enabled: true, webhook_url: 'https://open.feishu.cn/open-apis/bot/v2/hook/demo', format: 'feishu' });
        if (p === '/api/contexts') return json([]);
        if (p === '/api/keys') return json(keys);
        if (p === '/api/backup/files') return json(backups);
        if (p === '/api/backup/imports') return json([]);
        if (p === '/api/auth/settings') {
          return json({
            local_enabled: true,
            providers: [
              { kind: 'ldap', enabled: true, source: 'page', shadowed: false, config: { url: 'ldaps://ldap.example.invalid' }, secret_configured: true },
              { kind: 'oidc', enabled: false, source: 'page', shadowed: false, config: {}, secret_configured: false },
              { kind: 'feishu', enabled: false, source: 'page', shadowed: false, config: {}, secret_configured: false },
            ],
          });
        }
        if (p === '/api/search') return json(searchHits);
        if (p === '/api/topology/layers') {
          return json({
            nodes: [
              { id: site.id, name: site.name, type: 'location', kind: '站点' },
              { id: host.id, name: host.name, type: 'host', kind: '物理机', location_id: site.id, ip: '10.10.0.10' },
              { id: vm.id, name: vm.name, type: 'host', kind: '虚拟机', location_id: site.id, parent_id: host.id },
              { id: svc.id, name: svc.name, type: 'service', host_id: vm.id },
            ],
            edges: [{ from: svc.id, to: host.id, kind: '依赖' }],
          });
        }
        if (p === '/api/assets/service:immich') return json(svc);
        if (p === '/api/assets/service:immich/detail') return json({ object: svc, notes: [], credentials: [], changes, referenced_by: [] });
        if (p === '/api/services/service:immich') return json({ service: svc, host: vm, ips: [], ports: [], endpoints: [], dependencies: [], versions: [] });
        if (p === '/api/services/service:immich/topology') return json({ nodes: ['service:immich'], details: [{ id: 'service:immich', name: svc.name, type: 'service' }], edges: [] });
        if (p === '/api/services/service:immich/impact') return json({ root: svc, hosts: [], services: [], endpoints: [] });
        if (p === '/api/assets/host:pve') return json(host);
        if (p === '/api/assets/host:pve/detail') return json({ object: host, notes: [], credentials: [], changes, referenced_by: [] });
        if (p === '/api/assets/host:vm1') return json(vm);
        if (p === '/api/assets/location:bj') return json(site);
        if (p === '/api/hosts/host:pve/inventory') return json({ hosts: ['host:vm1'], services: [], ips: [] });
        if (p === '/api/hosts/host:pve/impact') return json({ root: host, hosts: [{ object: vm, path: ['host:pve', 'host:vm1'] }], services: [{ object: svc, path: ['host:pve', 'host:vm1', 'service:immich'] }], endpoints: [] });
        if (p === '/api/hosts/host:pve/topology') return json({ nodes: ['host:pve', 'host:vm1'], details: [{ id: 'host:pve', name: host.name, type: 'host' }, { id: 'host:vm1', name: vm.name, type: 'host' }], edges: [{ from: 'host:pve', to: 'host:vm1', kind: '父主机' }] });
        return json([]);
      });
      await installBundle(page);
    }

    // 1. 登录页 h1 行高修复验证（24px / 32px，无行高倒挂）
    const loginPage = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    await routeMock(loginPage, false);
    await loginPage.goto('http://rollbook.test/');
    await loginPage.locator('#login-form h1').waitFor({ state: 'visible' });
    const h1Metrics = await loginPage.locator('#login-form h1').evaluate((el) => {
      const s = getComputedStyle(el);
      return { fontSize: parseFloat(s.fontSize), lineHeight: parseFloat(s.lineHeight) };
    });
    assert.ok(h1Metrics.fontSize >= 24 && h1Metrics.lineHeight >= 32 && h1Metrics.lineHeight > h1Metrics.fontSize, JSON.stringify(h1Metrics));
    await loginPage.close();

    // 2. 深色桌面（1440x900）：暗色链接对比度 >= 4.5:1、按钮字号 >= 14px、ReactFlow Controls 可见、危险按钮红底、Webhook/设置表单
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
    page.setDefaultTimeout(6000);
    await page.addInitScript(() => localStorage.setItem('rollbook.theme', 'dark'));
    await routeMock(page, true);
    await page.goto('http://rollbook.test/');
    await page.locator('.overview-site-name').first().waitFor();

    // 桌面 1440px 下汉堡菜单隐藏，顶栏仅左搜索与右主题/头像
    assert.equal(await page.locator('.mobile-menu').isVisible(), false, '桌面 1440px 下 .mobile-menu 不应可见');

    // 暗色链接对比度 >= 4.5:1
    const siteLinkColors = await page.locator('.overview-site-name').first().evaluate((el) => ({
      fg: getComputedStyle(el).color,
      bg: getComputedStyle(el.closest('.overview-site')).backgroundColor,
    }));
    const siteRatio = contrastRatio(siteLinkColors.fg, siteLinkColors.bg);
    assert.ok(siteRatio >= 4.5, `暗色站点名对比度不足: ${siteRatio.toFixed(2)} ${JSON.stringify(siteLinkColors)}`);

    // 总览全部可见按钮字号 >= 14px
    const minOverviewBtnFont = await page.locator('#content button:visible').evaluateAll((els) =>
      Math.min(...els.map((el) => parseFloat(getComputedStyle(el).fontSize)))
    );
    assert.ok(minOverviewBtnFont >= 14, `总览存在小于 14px 的按钮: ${minOverviewBtnFont}`);

    // 拓扑暗色 Controls 对比度 >= 4.5:1（无白底白字）
    await page.locator('#nav button[data-view="topology"]').click();
    await page.locator('.react-flow__controls-button').first().waitFor({ state: 'visible' });
    const controlsColors = await page.locator('.react-flow__controls-button').first().evaluate((el) => ({
      fg: getComputedStyle(el).color,
      bg: getComputedStyle(el).backgroundColor,
    }));
    const controlsRatio = contrastRatio(controlsColors.fg, controlsColors.bg);
    assert.ok(controlsRatio >= 4.5, `ReactFlow 暗色 Controls 对比度不足: ${controlsRatio.toFixed(2)} ${JSON.stringify(controlsColors)}`);

    // 待处理：批准后侧栏角标经共享 queryClient 同步更新 + Webhook 表单规范排布不粘连
    await page.locator('#nav button[data-view="pendingHub"]').click();
    assert.equal((await page.locator('#nav .nav-badge').innerText()).trim(), '1');
    await page.getByRole('button', { name: '批准', exact: true }).click();
    await page.locator('#nav .nav-badge').waitFor({ state: 'detached' });

    await page.getByRole('tab', { name: /有新版本/ }).click();
    await page.locator('.webhook-alert-form').waitFor({ state: 'visible' });
    const webhookLayout = await page.locator('.webhook-alert-form').evaluate((form) => {
      const urlField = form.querySelector('.form-field');
      const labelSpan = urlField.querySelector('span').getBoundingClientRect();
      const inputRect = urlField.querySelector('input[type="url"]').getBoundingClientRect();
      return {
        labelBottom: labelSpan.bottom,
        inputTop: inputRect.top,
        inputWidth: inputRect.width,
        overflow: document.documentElement.scrollWidth - innerWidth,
      };
    });
    assert.ok(webhookLayout.inputTop >= webhookLayout.labelBottom + 4, `Webhook 标签与输入框粘连: ${JSON.stringify(webhookLayout)}`);
    assert.ok(webhookLayout.inputWidth >= 280, `Webhook URL 输入框过窄: ${JSON.stringify(webhookLayout)}`);
    assert.ok(webhookLayout.overflow <= 0);

    // Agent 接入：吊销按钮保持危险红底 + 权限下拉单行齐整不撑满换行
    await page.locator('#nav button[data-view="agent"]').click();
    await page.locator('#content .row').first().waitFor();
    const keyRowMetrics = await page.locator('#content .row').first().evaluate((row) => {
      const sel = row.querySelector('select.key-level-select');
      const editBtn = [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === '编辑');
      const revokeBtn = [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === '吊销');
      return {
        rowWidth: row.getBoundingClientRect().width,
        selectRect: sel.getBoundingClientRect().toJSON(),
        editRect: editBtn.getBoundingClientRect().toJSON(),
        revokeRect: revokeBtn.getBoundingClientRect().toJSON(),
        revokeBg: getComputedStyle(revokeBtn).backgroundColor,
        editBg: getComputedStyle(editBtn).backgroundColor,
      };
    });
    assert.notEqual(keyRowMetrics.revokeBg, keyRowMetrics.editBg, `吊销危险按钮样式被吞噬: ${JSON.stringify(keyRowMetrics)}`);
    assert.ok(keyRowMetrics.selectRect.width < keyRowMetrics.rowWidth * 0.5, `权限下拉框占满整行: ${JSON.stringify(keyRowMetrics)}`);
    assert.ok(Math.abs(keyRowMetrics.selectRect.top - keyRowMetrics.revokeRect.top) <= 6, `权限下拉与按钮未对齐同行: ${JSON.stringify(keyRowMetrics)}`);

    // 系统设置 LDAP：settings-meta 撑满表单宽 + 保存/测试连通水平对齐
    await page.locator('#nav button[data-view="settings"]').click();
    await page.getByRole('button', { name: 'LDAP / LDAPS' }).click();
    await page.locator('.auth-provider .settings-meta').waitFor({ state: 'visible' });
    const ldapMetrics = await page.locator('.auth-provider').evaluate((form) => {
      const formW = form.getBoundingClientRect().width;
      const metaW = form.querySelector('.settings-meta').getBoundingClientRect().width;
      const btns = [...form.querySelectorAll('.form-actions button')].map((b) => b.getBoundingClientRect().toJSON());
      return { formW, metaW, btns };
    });
    assert.ok(ldapMetrics.metaW >= ldapMetrics.formW * 0.95, `settings-meta 在 flex 下偏窄: ${JSON.stringify(ldapMetrics)}`);
    assert.equal(ldapMetrics.btns.length, 2);
    assert.ok(Math.abs(ldapMetrics.btns[0].top - ldapMetrics.btns[1].top) <= 2, `保存与测试连通未水平对齐: ${JSON.stringify(ldapMetrics)}`);

    // 备份页：选择恢复危险红底 + 自定义中文文件选择 + 导入方式下拉不截断
    await page.getByRole('button', { name: '备份与恢复' }).click();
    await page.locator('.file-picker').first().waitFor({ state: 'visible' });
    const backupMetrics = await page.evaluate(() => {
      const restoreBtn = [...document.querySelectorAll('#content button')].find((b) => b.textContent.trim() === '选择恢复');
      const downloadBtn = [...document.querySelectorAll('#content a.ui-button')].find((b) => b.textContent.trim() === '下载');
      const modeSelect = document.querySelector('.settings-import-form select');
      const pickerText = document.querySelector('.file-picker').textContent;
      return {
        restoreBg: getComputedStyle(restoreBtn).backgroundColor,
        downloadBg: getComputedStyle(downloadBtn).backgroundColor,
        selectWidth: modeSelect.getBoundingClientRect().width,
        pickerText,
      };
    });
    assert.notEqual(backupMetrics.restoreBg, backupMetrics.downloadBg, `选择恢复危险样式被吞噬: ${JSON.stringify(backupMetrics)}`);
    assert.ok(backupMetrics.selectWidth >= 400, `导入方式下拉框过窄: ${JSON.stringify(backupMetrics)}`);
    assert.match(backupMetrics.pickerText, /选择文件.*未选择文件/);

    // 个人设置：StatusBadge 样式生效、与「绑定飞书」保持清晰间距、且提供语言与主题偏好
    await page.goto('http://rollbook.test/settings/personal');
    await page.locator('.feishu-bind-row').waitFor({ state: 'visible' });
    const feishuGap = await page.locator('.feishu-bind-row').evaluate((row) => {
      const badge = row.querySelector('.status-badge');
      const link = row.querySelector('a');
      const br = badge.getBoundingClientRect();
      const lr = link.getBoundingClientRect();
      const bs = getComputedStyle(badge);
      return {
        gap: lr.left - br.right,
        paddingLeft: parseFloat(bs.paddingLeft),
        radius: parseFloat(bs.borderTopLeftRadius),
        bg: bs.backgroundColor,
      };
    });
    assert.ok(feishuGap.gap >= 8, `尚未绑定飞书与绑定飞书按钮粘连: ${JSON.stringify(feishuGap)}`);
    assert.ok(feishuGap.paddingLeft >= 6 && feishuGap.radius >= 4 && feishuGap.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(feishuGap));

    // 搜索页：network/uplink/credential/note 全中文翻译 + 在用状态为语义绿而非选中蓝
    await page.goto('http://rollbook.test/search');
    await page.locator('.search-box input').fill('test');
    await page.locator('.search-box button[type="submit"]').click();
    await page.locator('.search-answer').first().waitFor();
    const searchText = await page.locator('#content').innerText();
    for (const label of ['网段', '网络接入', '凭据引用', '笔记']) {
      assert.ok(searchText.includes(label), `搜索页缺少类型翻译 ${label}: ${searchText}`);
    }
    const activeBadgeTone = await page.locator('.search-answer .status-badge').first().getAttribute('data-tone');
    assert.equal(activeBadgeTone, 'success', '在用状态徽标应使用语义绿 success');

    // 服务详情：中文字段词典生效，不裸露 host id / deploy method / config path + 暗色面包屑对比度 >= 4.5:1
    await page.locator('#nav button[data-view="assets"]').click();
    await page.getByRole('tab', { name: '服务' }).click();
    await page.locator('.catalog-table tbody tr').first().click();
    await page.getByRole('heading', { name: 'Immich 相册' }).waitFor();
    const detailText = await page.locator('#content').innerText();
    assert.ok(detailText.includes('部署方式') && detailText.includes('配置路径'), `详情页未中文化字段名: ${detailText}`);
    assert.equal(/deploy method|config path|host id/i.test(detailText), false, `详情页残留英文列名: ${detailText}`);
    const breadcrumbColors = await page.locator('.detail-breadcrumb button').first().evaluate((el) => ({
      fg: getComputedStyle(el).color,
      bg: getComputedStyle(document.body).backgroundColor,
    }));
    assert.ok(contrastRatio(breadcrumbColors.fg, breadcrumbColors.bg) >= 4.5, `暗色面包屑对比度不足: ${JSON.stringify(breadcrumbColors)}`);

    // 侧栏「变更与上下文」入口在 /changes 与 /contexts 均高亮，审计操作中文化与 <time title=ISO>
    await page.locator('#nav button[data-view="changes"]').click();
    await page.getByText('修改 · host:pve').waitFor();
    assert.equal(await page.locator('#nav button[data-view="changes"]').getAttribute('aria-current'), 'page');
    assert.equal(await page.locator('#content time.mono').first().getAttribute('title'), '2026-12-15T01:30:00Z');
    await page.goto('http://rollbook.test/contexts');
    await page.getByRole('heading', { name: '共享上下文' }).waitFor();
    assert.equal(await page.locator('#nav button[data-view="changes"]').getAttribute('aria-current'), 'page');

    // 3. 移动端（390px & 320px）浅深双主题：2 行顶栏 <= 120px、主行对齐、零横向溢出
    for (const width of [390, 320]) {
      for (const theme of ['light', 'dark']) {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate((value) => {
          localStorage.setItem('rollbook.theme', value);
          document.documentElement.dataset.theme = value;
        }, theme);
        await page.goto('http://rollbook.test/');
        await page.locator('#mobile-search').waitFor({ state: 'visible' });
        const topbar = await page.evaluate(() => {
          const header = document.querySelector('header.topbar').getBoundingClientRect();
          const menu = document.querySelector('.mobile-menu').getBoundingClientRect();
          const toggle = document.querySelector('.theme-toggle').getBoundingClientRect();
          const avatar = document.querySelector('.account-avatar').getBoundingClientRect();
          const search = document.querySelector('#mobile-search').getBoundingClientRect();
          return {
            headerHeight: header.height,
            menuTop: menu.top,
            toggleTop: toggle.top,
            avatarTop: avatar.top,
            searchTop: search.top,
            overflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        assert.ok(topbar.headerHeight <= 120, `移动端顶栏过高 (${width}px ${theme}): ${JSON.stringify(topbar)}`);
        assert.ok(Math.abs(topbar.menuTop - topbar.avatarTop) <= 2 && Math.abs(topbar.toggleTop - topbar.avatarTop) <= 2, `移动端顶栏第一行未对齐: ${JSON.stringify(topbar)}`);
        assert.ok(topbar.searchTop > topbar.avatarTop + 20, `搜索栏应位于第二行: ${JSON.stringify(topbar)}`);
        assert.ok(topbar.overflow <= 0, `移动端横向溢出 (${width}px ${theme}): ${JSON.stringify(topbar)}`);
      }
    }

    await page.close();
  } finally {
    await browser.close();
  }
});
