const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const distDir = path.join(__dirname, 'dist');
const mime = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

function parseRgb(str) {
  const m = String(str).match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  if (!m) throw new Error('Unable to parse RGB: ' + str);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function buildFixtures() {
  const sites = [
    { id: 'location:bj', type: 'location', name: '北京宅机房', status: '在用', rev: 1, kind: '站点', fields: { kind: '站点', city: '北京' } },
    { id: 'location:rack', type: 'location', name: '12U 机柜 A', status: '在用', rev: 1, kind: '机柜', fields: { kind: '机柜', parent_id: 'location:bj' } },
    { id: 'location:cloud', type: 'location', name: '云上节点', status: '在用', rev: 1, kind: '站点', fields: { kind: '站点' } },
  ];
  const hosts = [
    { id: 'host:pve', type: 'host', name: 'Proxmox VE 01', status: '在用', rev: 3, kind: '物理机', site_id: 'location:bj', site_name: '北京宅机房', primary_ip: '10.10.0.10', fields: { kind: '物理机', location_id: 'location:rack', model: 'MS-01' } },
    { id: 'host:vm-app', type: 'host', name: 'Docker 应用虚机', status: '在用', rev: 2, kind: '虚拟机', site_id: 'location:bj', site_name: '北京宅机房', primary_ip: '10.10.0.21', fields: { kind: '虚拟机', location_id: 'location:rack', parent_host_id: 'host:pve' } },
    { id: 'host:nas', type: 'host', name: '群晖 NAS', status: '在用', rev: 1, kind: 'NAS', site_id: 'location:bj', site_name: '北京宅机房', primary_ip: '10.10.0.30', fields: { kind: 'NAS', location_id: 'location:rack' } },
    { id: 'host:vps', type: 'host', name: '边缘反代节点', status: '在用', rev: 1, kind: '虚拟机', site_id: 'location:cloud', site_name: '云上节点', primary_ip: '198.51.100.8', fields: { kind: '虚拟机', location_id: 'location:cloud' } },
  ];
  const services = [
    { id: 'service:immich', type: 'service', name: 'Immich 相册', status: '在用', rev: 2, site_id: 'location:bj', site_name: '北京宅机房', host_id: 'host:vm-app', host_name: 'Docker 应用虚机', primary_ip: '10.10.0.21', fields: { host_id: 'host:vm-app', deploy_method: 'docker-compose' } },
    { id: 'service:caddy', type: 'service', name: 'Caddy 反代', status: '在用', rev: 1, site_id: 'location:cloud', site_name: '云上节点', host_id: 'host:vps', host_name: '边缘反代节点', primary_ip: '198.51.100.8', fields: { host_id: 'host:vps' } },
  ];
  const endpoints = [
    { id: 'endpoint:photos', type: 'endpoint', name: '相册外网入口', status: '在用', rev: 1, host_id: 'service:immich', url: 'https://photos.example.invalid/', fields: { service_id: 'service:immich', kind: '反向代理', url: 'https://photos.example.invalid/' } },
    { id: 'endpoint:unsafe', type: 'endpoint', name: '异常协议入口', status: '在用', rev: 1, host_id: 'service:caddy', url: 'javascript:alert(1)', fields: { service_id: 'service:caddy', kind: '内网直连', url: 'javascript:alert(1)' } },
  ];
  const proposals = [
    {
      id: 'change:upd-1',
      type: 'change',
      name: '更新主机系统版本',
      created_at: '2026-12-15T08:00:00Z',
      fields: {
        action: 'update',
        object_type: 'host',
        object_id: 'host:pve',
        actor: 'ops-agent',
        reason: '巡检发现系统升级与新管理地址',
        base_rev: 2,
        current_rev: 3,
        conflicts: ['os_version'],
        base_object: { name: 'Proxmox VE 01', fields: { os_version: '8.3', mgmt_url: 'https://10.10.0.10:8006' } },
        diff_json: JSON.stringify({ fields: { os_version: '8.4', mgmt_url: 'https://pve.example.invalid:8006' } }),
      },
    },
    {
      id: 'change:add-2',
      type: 'change',
      name: '新增服务提议',
      created_at: '2026-12-15T08:10:00Z',
      fields: {
        action: 'create',
        object_type: 'service',
        object_id: 'service:vault',
        actor: 'ops-agent',
        reason: '登记新部署密码库',
        base_rev: 0,
        current_rev: 0,
        diff_json: JSON.stringify({ name: 'Vaultwarden', fields: { host_id: 'host:vm-app', config_path: '/srv/vault' } }),
      },
    },
    {
      id: 'change:del-3',
      type: 'change',
      name: '删除旧入口',
      created_at: '2026-12-15T08:20:00Z',
      fields: {
        action: 'delete',
        object_type: 'endpoint',
        object_id: 'endpoint:legacy',
        actor: 'ops-agent',
        reason: '旧域名下线',
        base_rev: 1,
        current_rev: 1,
        base_object: { name: '旧相册入口' },
        diff_json: '{}',
      },
    },
  ];
  const layerNodes = [
    ...sites.map((s) => ({ id: s.id, name: s.name, type: 'location', kind: s.kind, parent_id: s.fields.parent_id })),
    ...hosts.map((h) => ({ id: h.id, name: h.name, type: 'host', kind: h.kind, ip: h.primary_ip, location_id: h.fields.location_id, parent_id: h.fields.parent_host_id })),
    ...services.map((s) => ({ id: s.id, name: s.name, type: 'service', host_id: s.fields.host_id, ip: s.primary_ip })),
    ...endpoints.map((e) => ({ id: e.id, name: e.name, type: 'endpoint', host_id: e.host_id, url: e.url })),
  ];
  const layerEdges = [
    { from: 'service:caddy', to: 'service:immich', kind: '依赖' },
  ];
  return { sites, hosts, services, endpoints, all: [...sites, ...hosts, ...services, ...endpoints], proposals, layerNodes, layerEdges };
}

async function setupRoutes(page, fixtures, options = {}) {
  let created = null;
  let signedIn = !options.unauth;
  let configCalls = 0;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text) => { window.__copied = text; } },
    });
  });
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
    if (p === '/api/auth/login' && req.method() === 'POST') {
      signedIn = true;
      return json({ login: 'owner' });
    }
    if (p === '/api/auth/session') return !signedIn ? json({ message: 'unauthorized' }, 401) : json({ login: 'owner', identity_type: 'local', can_change_password: true });
    if (p === '/api/config') {
      configCalls += 1;
      return json({ http_risk: false, login_methods: { local: true } });
    }
    if (p === '/api/version') return json({ version: 'v0.14.0', commit: '94e3ab3' });
    if (!signedIn) return json({ message: 'unauthorized' }, 401);
    if (p === '/api/browse') return json(fixtures.all.filter((x) => x.type === url.searchParams.get('type')));
    if (p === '/api/search') {
      const q = (url.searchParams.get('q') || '').toLowerCase();
      return json(
        fixtures.all.filter((x) =>
          [x.id, x.name, x.primary_ip, x.site_name, x.host_name, x.kind, x.url].some((v) => String(v || '').toLowerCase().includes(q))
        )
      );
    }
    if (p === '/api/topology/layers') return json({ nodes: fixtures.layerNodes, edges: fixtures.layerEdges });
    if (p === '/api/services/service:immich/topology') {
      return json({
        nodes: ['endpoint:photos', 'service:caddy', 'service:immich', 'host:vm-app', 'host:pve'],
        details: ['endpoint:photos', 'service:caddy', 'service:immich', 'host:vm-app', 'host:pve'].map((id) => {
          const item = fixtures.all.find((x) => x.id === id);
          return { id, name: item.name, type: item.type, kind: item.kind };
        }),
        edges: [
          { from: 'endpoint:photos', to: 'service:caddy', kind: '访问' },
          { from: 'service:caddy', to: 'service:immich', kind: '访问' },
          { from: 'service:immich', to: 'host:vm-app', kind: '宿主' },
          { from: 'host:vm-app', to: 'host:pve', kind: '父主机' },
        ],
      });
    }
    if (p === '/api/hosts/host:pve/impact') {
      return json({
        root: { id: 'host:pve', name: 'Proxmox VE 01', type: 'host' },
        hosts: [{ object: { id: 'host:vm-app', name: 'Docker 应用虚机', type: 'host' }, path: ['host:pve', 'host:vm-app'] }],
        services: [{ object: { id: 'service:immich', name: 'Immich 相册', type: 'service' }, path: ['host:pve', 'host:vm-app', 'service:immich'] }],
        endpoints: [{ object: { id: 'endpoint:photos', name: '相册外网入口', type: 'endpoint' }, path: ['host:pve', 'host:vm-app', 'service:immich', 'endpoint:photos'] }],
      });
    }
    if (p === '/api/changes') return json(fixtures.proposals);
    if (p === '/api/assets/unverified' || p === '/api/versions/outdated' || p === '/api/keys') return json([]);
    if (p === '/api/versions/alerts') return json({ enabled: false, format: 'feishu' });
    if (p === '/api/assets' && req.method() === 'POST') {
      created = JSON.parse(req.postData()).object;
      return json({ ...created, rev: 1 });
    }
    if (p.startsWith('/api/assets/') && p.endsWith('/detail')) {
      const id = p.slice('/api/assets/'.length, -'/detail'.length);
      return json({ object: fixtures.all.find((x) => x.id === id) || created || fixtures.hosts[0], notes: [], credentials: [], changes: [], referenced_by: [] });
    }
    if (p.startsWith('/api/assets/')) {
      const id = p.slice('/api/assets/'.length);
      return json(fixtures.all.find((x) => x.id === id) || created || fixtures.hosts[0]);
    }
    if (p.startsWith('/api/hosts/') && p.endsWith('/inventory')) return json({ hosts: ['host:vm-app'], services: [], ips: [] });
    if (p.startsWith('/api/hosts/') && p.endsWith('/topology')) return json({ nodes: ['host:pve', 'host:vm-app'], details: [{ id: 'host:pve', name: 'Proxmox VE 01', type: 'host' }, { id: 'host:vm-app', name: 'Docker 应用虚机', type: 'host' }], edges: [{ from: 'host:pve', to: 'host:vm-app', kind: '父主机' }] });
    if (p.startsWith('/api/services/')) return json({ service: fixtures.services[0], host: fixtures.hosts[1], ips: [], ports: [], endpoints: [fixtures.endpoints[0]], dependencies: [], versions: [], notes: [], changes: [] });
    return json([]);
  });
  return {
    getCreated: () => created,
    getConfigCalls: () => configCalls,
    setSignedIn: (value) => { signedIn = value; },
  };
}

test('Phase 2B 专项：⌘K Command Palette 键盘导航/防抖搜索/动作、拓扑 Inspector Drawer、AssetForm 三段分组与 Pending 视觉 Diff', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const fixtures = buildFixtures();

    // 0. 未登录状态下 Ctrl+K 不唤起 Command Palette
    const unauthPage = await browser.newPage({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN' });
    await setupRoutes(unauthPage, fixtures, { unauth: true });
    await unauthPage.goto('http://rollbook.test/');
    await unauthPage.locator('#login-form').waitFor({ state: 'visible' });
    await unauthPage.keyboard.press('Control+k');
    assert.equal(await unauthPage.locator('.command-palette').count(), 0);
    await unauthPage.close();

    // 1. 已登录桌面端全链路交互验证
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN', colorScheme: 'light' });
    page.setDefaultTimeout(8000);
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    await page.addInitScript(() => localStorage.setItem('rollbook.theme', 'light'));
    const state = await setupRoutes(page, fixtures);
    await page.goto('http://rollbook.test/');
    await page.locator('.overview-layout').waitFor();

    // 1a. Command Palette：空态 12 项快捷导航 + 2 项高频动作，键盘 ↑/↓ 与 aria-activedescendant、Escape 回焦
    const topSearchBtn = page.locator('button.top-search');
    await topSearchBtn.click();
    const palette = page.locator('.command-palette');
    await palette.waitFor({ state: 'visible' });
    const cpInput = palette.locator('.command-palette-input');
    await page.waitForFunction(() => document.activeElement === document.querySelector('.command-palette-input'));
    assert.equal(await cpInput.evaluate((el) => el === document.activeElement), true);
    assert.equal(await palette.locator('[role="listbox"] [role="option"]').count(), 14);
    const firstActive = await cpInput.getAttribute('aria-activedescendant');
    await page.keyboard.press('ArrowDown');
    const secondActive = await cpInput.getAttribute('aria-activedescendant');
    assert.notEqual(secondActive, firstActive);
    await page.keyboard.press('ArrowUp');
    assert.equal(await cpInput.getAttribute('aria-activedescendant'), firstActive);
    // 切换主题高频动作
    await palette.getByRole('option', { name: /切换浅\/深主题/ }).click();
    await palette.waitFor({ state: 'detached' });
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    // 等待 Radix FocusScope 异步恢复焦点至触发元素
    await page.waitForFunction(() => document.activeElement === document.querySelector('button.top-search'));
    assert.equal(await topSearchBtn.evaluate((el) => el === document.activeElement), true);

    // 1b-debounce. Command Palette 防抖期不闪现空态，改词防抖期不残留/不误开旧结果，防抖中按 Enter 携带当前词进完整搜索页
    await page.keyboard.press('Control+k');
    await palette.waitFor({ state: 'visible' });
    await page.evaluate(() => {
      const box = document.getElementById('command-palette-listbox');
      window.__cpSawEmpty = false;
      window.__cpSawSearching = false;
      window.__cpObserver = new MutationObserver(() => {
        if (box?.querySelector('.command-palette-empty')) window.__cpSawEmpty = true;
        if (box?.querySelector('.command-palette-status')) window.__cpSawSearching = true;
      });
      window.__cpObserver.observe(box, { childList: true, subtree: true });
    });
    await cpInput.fill('Proxmox');
    await palette.getByRole('option', { name: /Proxmox VE 01/ }).waitFor();
    const firstDebounceTrace = await page.evaluate(() => {
      window.__cpObserver?.disconnect();
      return { sawEmpty: window.__cpSawEmpty, sawSearching: window.__cpSawSearching };
    });
    assert.equal(firstDebounceTrace.sawSearching, true, '首次键入防抖期间应展示「正在搜索…」');
    assert.equal(firstDebounceTrace.sawEmpty, false, '首次键入防抖期间不得闪现「没有匹配的资产记录」');

    // 快速改词「群晖」并在 160ms 防抖窗口内立即检查 DOM 与按 Enter
    const rapidChange = await page.evaluate(async () => {
      const input = document.querySelector('.command-palette-input');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, '群晖');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const optionTexts = [...document.querySelectorAll('.command-palette [role="option"]')].map((el) => el.textContent || '');
      const hasSearching = Boolean(document.querySelector('.command-palette-status'));
      const hasEmpty = Boolean(document.querySelector('.command-palette-empty'));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      return { optionTexts, hasSearching, hasEmpty };
    });
    assert.equal(rapidChange.hasSearching, true, JSON.stringify(rapidChange));
    assert.equal(rapidChange.hasEmpty, false, JSON.stringify(rapidChange));
    assert.equal(rapidChange.optionTexts.some((txt) => txt.includes('Proxmox')), false, `改词防抖期内不得残留旧结果: ${JSON.stringify(rapidChange)}`);
    await palette.waitFor({ state: 'detached' });
    await page.waitForURL('**/search');
    await page.locator('.search-box input').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.search-box input').inputValue(), '群晖');

    // 无命中查询在防抖及请求结束后正常展示空态
    await page.keyboard.press('Control+k');
    await palette.waitFor({ state: 'visible' });
    await cpInput.fill('绝对不存在的资产xyz');
    await palette.locator('.command-palette-empty').waitFor({ state: 'visible' });
    await page.keyboard.press('Escape');
    await palette.waitFor({ state: 'detached' });

    // 1b. Command Palette：防抖实时搜索 IP/服务，Enter 直达资产详情
    await page.keyboard.press('Meta+k');
    await palette.waitFor({ state: 'visible' });
    await cpInput.fill('10.10.0.21');
    const vmOption = palette.getByRole('option', { name: /设备与主机[\s\S]*Docker 应用虚机/ });
    await vmOption.waitFor();
    assert.match(await vmOption.innerText(), /北京宅机房[\s\S]*10\.10\.0\.21/);
    await page.keyboard.press('Enter');
    await palette.waitFor({ state: 'detached' });
    await page.getByRole('heading', { name: 'Docker 应用虚机' }).waitFor();

    // 1c. Command Palette：登记资产动作直接打开三段分组 AssetForm
    await page.keyboard.press('Control+k');
    await palette.waitFor({ state: 'visible' });
    await palette.getByRole('option', { name: /登记资产/ }).click();
    const form = page.locator('.asset-form');
    await form.waitFor({ state: 'visible' });
    // 验证三段清晰分组与规范「必填」语义（零裸 *）
    assert.equal(await form.locator('fieldset[data-section="basic"] legend').innerText(), '基本信息');
    assert.equal(await form.locator('fieldset[data-section="relations"] legend').innerText(), '位置与归属');
    assert.match(await form.locator('details.form-advanced summary').innerText(), /进阶设置/);
    assert.ok((await form.locator('.required-tag').count()) >= 4);
    assert.equal((await form.innerText()).includes(' *'), false, 'AssetForm 不得含裸露星号');
    // 技术 ID 降级至进阶设置但仍自动 slug 并在摘要展示，展开可手动自定义编辑
    await form.locator('#asset-field-name').fill('实验室主机');
    assert.equal((await form.locator('.form-advanced-id').innerText()).trim(), 'host:实验室主机');
    assert.equal(await form.locator('#asset-field-id').isVisible(), false);
    await form.locator('#asset-field-kind').selectOption('物理机');
    await form.locator('#asset-field-reason').fill('测试录入');

    // 回归：展开清空 ID 并重新折叠「进阶设置」后提交，不得报 not focusable，应自动展开并聚焦 ID 字段展示错误
    await form.locator('details.form-advanced summary').click();
    await form.locator('#asset-field-id').waitFor({ state: 'visible' });
    assert.equal(await form.locator('#asset-field-id').getAttribute('aria-required'), 'true');
    await form.locator('#asset-field-id').fill('');
    await form.locator('details.form-advanced summary').click();
    assert.equal(await form.locator('details.form-advanced').evaluate((el) => el.open), false);
    await form.getByRole('button', { name: '创建' }).click();
    await form.locator('#asset-field-id').waitFor({ state: 'visible' });
    assert.equal(await form.locator('details.form-advanced').evaluate((el) => el.open), true);
    assert.equal(await form.locator('#asset-field-id').getAttribute('aria-invalid'), 'true');
    assert.equal(await form.locator('#asset-field-id').getAttribute('aria-describedby'), 'asset-error-id');
    await form.locator('#asset-error-id').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.activeElement === document.querySelector('#asset-field-id'));
    assert.equal(consoleErrors.some((msg) => /not focusable/i.test(msg)), false, `折叠 ID 校验不得触发原生 not focusable 错误: ${JSON.stringify(consoleErrors)}`);

    // 仅含类型前缀 host: 且折叠时提交同样自动展开并提示
    await form.locator('#asset-field-id').fill('host:');
    await form.locator('details.form-advanced summary').click();
    assert.equal(await form.locator('details.form-advanced').evaluate((el) => el.open), false);
    await form.getByRole('button', { name: '创建' }).click();
    await form.locator('#asset-field-id').waitFor({ state: 'visible' });
    assert.equal(await form.locator('#asset-field-id').getAttribute('aria-invalid'), 'true');
    await form.locator('#asset-error-id').waitFor({ state: 'visible' });

    await form.locator('#asset-field-id').fill('host:lab-custom');
    assert.equal(await form.locator('#asset-field-id').getAttribute('aria-invalid'), 'false');
    // 校验 JSON 错误自动聚焦并标记 aria-invalid / aria-describedby
    await form.locator('#asset-field-resources_json').fill('{bad-json');
    await form.getByRole('button', { name: '创建' }).click();
    assert.equal(await form.locator('#asset-field-resources_json').getAttribute('aria-invalid'), 'true');
    assert.equal(await form.locator('#asset-field-resources_json').getAttribute('aria-describedby'), 'asset-error-resources_json');
    // 底栏不遮挡最后字段
    await form.locator('.asset-form-fields').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const reasonBox = await form.locator('#asset-field-reason').boundingBox();
    const actionsBox = await form.locator('.modal-actions').boundingBox();
    assert.ok(reasonBox && actionsBox && reasonBox.y + reasonBox.height <= actionsBox.y + 1, JSON.stringify({ reasonBox, actionsBox }));
    // 修正 JSON 并提交，验证自定义 ID 生效
    await form.locator('#asset-field-resources_json').fill('{"cpu":8}');
    await form.getByRole('button', { name: '创建' }).click();
    await page.locator('.modal').waitFor({ state: 'detached' });
    assert.equal(state.getCreated().id, 'host:lab-custom');
    assert.deepEqual(state.getCreated().fields.resources_json, { cpu: 8 });

    // 2. 拓扑页：紧凑卡片无「查看」按钮、小站点无冗余滚动条、右侧检视抽屉与暗色无漏白
    await page.locator('#nav button[data-view="topology"]').click();
    await page.locator('.topology-site-card').first().waitFor();
    assert.equal(await page.locator('.topology-host-card .ghost').count(), 0);
    // 小站点（云上节点只有 1 台主机）内容高度不触发冗余滚动条
    const smallSiteScroll = await page.getByRole('region', { name: '云上节点 站点内容' }).evaluate((el) => ({
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
    }));
    assert.ok(smallSiteScroll.scrollHeight <= smallSiteScroll.clientHeight + 2, JSON.stringify(smallSiteScroll));

    // 点击主机节点滑出右侧 Inspector Drawer，不阻塞点击切换另一节点
    await page.locator('.topology-host-card').filter({ hasText: 'Proxmox VE 01' }).locator('.topology-host-trigger').click();
    const inspector = page.locator('aside.topology-inspector');
    await inspector.waitFor({ state: 'visible' });
    assert.match(await inspector.innerText(), /Proxmox VE 01[\s\S]*10\.10\.0\.10[\s\S]*Docker 应用虚机/);
    // 一键复制 IP
    await inspector.getByRole('button', { name: '复制 10.10.0.10' }).click();
    assert.equal(await page.evaluate(() => window.__copied), '10.10.0.10');
    // 直接点击画布上另一主机卡片，不阻塞切换检视
    await page.locator('.topology-host-card').filter({ hasText: '群晖 NAS' }).locator('.topology-host-trigger').click();
    await inspector.getByRole('heading', { name: '群晖 NAS' }).waitFor();
    // 回到 PVE 并通过检视抽屉子资产切换至虚拟机 → 服务 → 入口（验证安全 URL 白名单）
    await page.locator('.topology-host-card').filter({ hasText: 'Proxmox VE 01' }).locator('.topology-host-trigger').click();
    await inspector.getByRole('button', { name: /Docker 应用虚机/ }).click();
    await inspector.getByRole('button', { name: /Immich 相册/ }).click();
    await inspector.getByRole('button', { name: /相册外网入口/ }).click();
    assert.equal(await inspector.locator('a[href="https://photos.example.invalid/"]').count(), 1);
    // 验证危险 javascript: URL 不被渲染为链接
    await page.locator('.topology-host-card').filter({ hasText: '边缘反代节点' }).locator('.topology-host-trigger').click();
    await inspector.getByRole('button', { name: /Caddy 反代/ }).click();
    await inspector.getByRole('button', { name: /异常协议入口/ }).click();
    assert.equal(await inspector.locator('a[href^="javascript:"]').count(), 0);
    // 从 Inspector Drawer 跳转影响面与访问链
    await page.locator('.topology-host-card').filter({ hasText: 'Proxmox VE 01' }).locator('.topology-host-trigger').click();
    await inspector.getByRole('button', { name: '查看影响面' }).click();
    await page.locator('.topology-flow .react-flow__node').filter({ hasText: 'Immich 相册' }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('view'), 'impact');
    // 暗色主题下检视抽屉与 ReactFlow Controls 无漏白
    const darkColors = await page.evaluate(() => {
      const insp = getComputedStyle(document.querySelector('aside.topology-inspector')).backgroundColor;
      const ctrl = getComputedStyle(document.querySelector('.react-flow__controls-button')).backgroundColor;
      return { insp, ctrl };
    });
    assert.ok(parseRgb(darkColors.insp)[0] < 40, `暗色 Inspector 背景漏白: ${JSON.stringify(darkColors)}`);
    assert.ok(parseRgb(darkColors.ctrl)[0] < 40, `暗色 Controls 背景漏白: ${JSON.stringify(darkColors)}`);
    // Escape 关闭检视抽屉
    await page.keyboard.press('Escape');
    await inspector.waitFor({ state: 'detached' });

    // 3. Pending 提案新旧值视觉 Diff（update 删除线→绿高亮、create 高亮、delete 删除线、技术字段等宽、冲突提示）
    await page.locator('#nav button[data-view="pendingHub"]').click();
    await page.locator('.proposal-diff').first().waitFor();
    const updateRow = page.locator('.proposal-diff-row[data-diff-kind="update"]').first();
    const oldEl = updateRow.locator('del.diff-old');
    const newEl = updateRow.locator('ins.diff-new');
    assert.equal((await oldEl.innerText()).trim(), '8.3');
    assert.equal((await newEl.innerText()).trim(), '8.4');
    const diffStyles = await updateRow.evaluate((row) => {
      const del = getComputedStyle(row.querySelector('del.diff-old'));
      const ins = getComputedStyle(row.querySelector('ins.diff-new'));
      return {
        delLine: del.textDecorationLine,
        delBg: del.backgroundColor,
        insBg: ins.backgroundColor,
        delMono: row.querySelector('del.diff-old').classList.contains('mono'),
      };
    });
    assert.ok(diffStyles.delLine.includes('line-through'), JSON.stringify(diffStyles));
    assert.notEqual(diffStyles.delBg, diffStyles.insBg);
    assert.equal(diffStyles.delMono, true);
    assert.equal(await updateRow.locator('.diff-conflict-badge').count(), 1);
    assert.ok((await page.locator('.proposal-diff-row[data-diff-kind="create"] ins.diff-new').count()) >= 1);
    assert.equal(await page.locator('.proposal-diff-row[data-diff-kind="delete"] del.diff-old').count(), 1);

    // 3b. 会话失效（401 -> rollbook:unauthorized）关闭 Command Palette、重新拉取 /api/config，重登录后面板不残留弹出
    await page.keyboard.press('Control+k');
    await palette.waitFor({ state: 'visible' });
    const configBefore401 = state.getConfigCalls();
    state.setSignedIn(false);
    await cpInput.fill('expire-session-401');
    await palette.waitFor({ state: 'detached' });
    await page.locator('#login-form').waitFor({ state: 'visible' });
    assert.ok(state.getConfigCalls() > configBefore401, `会话失效退回登录页时应重新拉取 /api/config (before=${configBefore401}, after=${state.getConfigCalls()})`);
    await page.locator('#login-form input[name="login"]').fill('owner');
    await page.locator('#login-form input[name="password"]').fill('password');
    await page.locator('#login-form button[type="submit"]').click();
    await page.locator('#app').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.command-palette').count(), 0, '无刷新重登录后 Command Palette 不得残留弹出');
    await page.close();

    // 4. 多视口（1440/1024/768/390/320）浅深双主题零横滚验收与可选配对截图输出
    const shotDir = process.env.ROLLBOOK_PHASE2B_SHOTS;
    const snap = async (p, name) => {
      if (!shotDir) return;
      fs.mkdirSync(shotDir, { recursive: true });
      await p.screenshot({ path: path.join(shotDir, `${name}.png`), animations: 'disabled' });
    };

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 320, height: 844 },
    ]) {
      for (const theme of ['light', 'dark']) {
        const p = await browser.newPage({ viewport, locale: 'zh-CN', colorScheme: theme });
        p.setDefaultTimeout(8000);
        await p.addInitScript((v) => localStorage.setItem('rollbook.theme', v), theme);
        await setupRoutes(p, fixtures);

        // Command Palette 弹出截图 & 零横滚
        await p.goto('http://rollbook.test/');
        await p.locator('.overview-layout').waitFor();
        await p.keyboard.press('Control+k');
        await p.locator('.command-palette').waitFor({ state: 'visible' });
        await p.locator('.command-palette-input').fill('10.10');
        await p.locator('.command-palette [role="option"]').first().waitFor();
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `palette overflow ${viewport.width} ${theme}`);
        await snap(p, `palette-${viewport.width}-${theme}`);
        await p.keyboard.press('Escape');

        // 拓扑页 + Inspector Drawer 截图 & 零横滚
        await p.goto('http://rollbook.test/topology');
        await p.locator('.topology-site-card').first().waitFor();
        await p.locator('.topology-host-card').filter({ hasText: 'Proxmox VE 01' }).locator('.topology-host-trigger').click();
        await p.locator('aside.topology-inspector').waitFor({ state: 'visible' });
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `topology inspector overflow ${viewport.width} ${theme}`);
        await snap(p, `topology-inspector-${viewport.width}-${theme}`);
        await p.keyboard.press('Escape');

        // Pending Diff 截图 & 零横滚
        await p.goto('http://rollbook.test/pending');
        await p.locator('.proposal-diff-row').first().waitFor();
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `pending diff overflow ${viewport.width} ${theme}`);
        await snap(p, `pending-diff-${viewport.width}-${theme}`);

        // AssetForm 三段分组截图（在 1440 / 768 / 390 / 320）
        if ([1440, 768, 390, 320].includes(viewport.width)) {
          await p.goto('http://rollbook.test/assets/hosts');
          await p.getByRole('button', { name: '新建' }).click();
          await p.locator('.asset-form').waitFor({ state: 'visible' });
          assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `asset-form overflow ${viewport.width} ${theme}`);
          await snap(p, `asset-form-${viewport.width}-${theme}`);
        }

        await p.close();
      }
    }
  } finally {
    await browser.close();
  }
});
