const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { installBundle } = require('./browser.bundle.cjs');

const distDir = path.join(__dirname, 'dist');
const publicDir = path.join(__dirname, 'public');
const mimeTypes = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${path.basename(filePath)} 应为有效 PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    colorType: buf[25],
  };
}

test('静态与品牌资产门禁：新石板蓝几何图标、PWA 清单、无旧墨绿残余、@source 保留', () => {
  const svg = fs.readFileSync(path.join(publicDir, 'icon.svg'), 'utf8');
  assert.match(svg, /viewBox="0 0 512 512"/);
  assert.equal(/<script/i.test(svg), false, 'icon.svg 不得包含脚本');
  assert.equal(/<text/i.test(svg), false, 'icon.svg 不得包含小字文本');
  assert.equal(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i.test(svg), false, 'icon.svg 不得包含外部链接');
  assert.equal(/173d3b|cff1dc/i.test(svg), false, 'icon.svg 不得残留旧墨绿');
  assert.match(svg, /#2563EB/i);
  assert.match(svg, /#1D4ED8/i);

  const png192 = readPngSize(path.join(publicDir, 'icon-192.png'));
  assert.equal(png192.width, 192);
  assert.equal(png192.height, 192);
  assert.equal(png192.colorType, 6, 'icon-192.png 应含透明通道 (RGBA)');

  const png512 = readPngSize(path.join(publicDir, 'icon-512.png'));
  assert.equal(png512.width, 512);
  assert.equal(png512.height, 512);
  assert.equal(png512.colorType, 6, 'icon-512.png 应含透明通道 (RGBA)');

  const manifest = JSON.parse(fs.readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.background_color, '#F8FAFC');
  assert.equal(manifest.theme_color, '#2563EB');

  const indexHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.match(indexHtml, /<meta name="theme-color" content="#2563EB">/);

  const styleEntry = fs.readFileSync(path.join(__dirname, 'src', 'style.css'), 'utf8');
  assert.match(styleEntry, /@import '\.\.\/\.\.\/docs\/frontend-standard\/tokens\.css';\s*@import '\.\/styles\/brand-overrides\.css';/);
  assert.match(styleEntry.trim(), /@source not '\.\.\/dist';$/);
});

test('Phase 2A 实机验证：浅/深视觉令牌覆盖、按钮去灰边、深色表面阶梯、图标加载与登录页分段/第三方/顶栏', async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    async function mountRoutes(page, { signedIn = false, loginMethods = { local: true, ldap: true, oidc: true, feishu: true } } = {}) {
      await page.route('http://rollbook.test/**', (route) => {
        const url = new URL(route.request().url());
        const p = decodeURIComponent(url.pathname);
        if (p.startsWith('/api/')) {
          if (p === '/api/auth/session') {
            return route.fulfill(signedIn ? { json: { login: 'owner', can_change_password: true } } : { status: 401, json: {} });
          }
          if (p === '/api/config') {
            return route.fulfill({ json: { http_risk: false, login_methods: loginMethods } });
          }
          if (p === '/api/version') {
            return route.fulfill({ json: { version: 'v0.14.0', commit: 'phase2a' } });
          }
          if (p === '/api/browse') {
            return route.fulfill({
              json:
                url.searchParams.get('type') === 'location'
                  ? [{ id: 'location:bj', type: 'location', name: '北京机房', status: '在用', fields: { kind: '站点' } }]
                  : [],
            });
          }
          if (p === '/api/keys') {
            return route.fulfill({
              json: [{ id: 'key:1', name: 'agent-reader', level: 'read', issuer_name: 'owner', note: '巡检', created_at: '2026-12-15T01:30:00Z' }],
            });
          }
          return route.fulfill({ json: [] });
        }
        const filePath = path.resolve(distDir, '.' + (path.extname(p) ? p : '/index.html'));
        if (!filePath.startsWith(distDir + path.sep) || !fs.existsSync(filePath)) {
          return route.fulfill({ status: 404, body: '' });
        }
        return route.fulfill({
          status: 200,
          contentType: mimeTypes[path.extname(filePath)] || 'application/octet-stream',
          body: fs.readFileSync(filePath),
        });
      });
      await installBundle(page);
    }

    // 1. 登录页：仅本地账号时不展示外部入口或分段控制器
    {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
      await mountRoutes(page, { signedIn: false, loginMethods: { local: true, ldap: false, oidc: false, feishu: false } });
      await page.goto('http://rollbook.test/');
      await page.locator('#login-form').waitFor({ state: 'visible' });
      assert.equal(await page.locator('.login-methods').count(), 0, '未启用 LDAP 时不应展示分段控制器');
      assert.equal(await page.locator('.login-external-section').count(), 0, '未启用 OIDC/飞书时不应展示第三方登录区');
      assert.equal(await page.locator('#login-form svg.brand-mark').count(), 1, '登录页应渲染新几何图形标 SVG');
      assert.equal(await page.locator('#login-form svg.brand-mark').getAttribute('aria-hidden'), 'true');
      await page.close();
    }

    // 2. 登录页：全登录方式（本地 + LDAP + OIDC + 飞书）在 1440/390/320px、浅/深双主题与中英双语均无碰撞无溢出
    for (const locale of ['zh-CN', 'en-US']) {
      for (const theme of ['light', 'dark']) {
        for (const viewport of [
          { width: 1440, height: 900 },
          { width: 390, height: 844 },
          { width: 320, height: 844 },
        ]) {
          const page = await browser.newPage({ viewport, locale, colorScheme: theme });
          await page.addInitScript(
            ([t, lang]) => {
              localStorage.setItem('rollbook.theme', t);
              localStorage.setItem('rollbook.language', lang);
            },
            [theme, locale === 'en-US' ? 'en' : 'zh-CN']
          );
          await mountRoutes(page, { signedIn: false });
          await page.goto('http://rollbook.test/');
          await page.locator('#login-form').waitFor({ state: 'visible' });

          const layout = await page.evaluate(() => {
            const controls = document.querySelector('.login-controls').getBoundingClientRect();
            const themeCtrl = document.querySelector('.login-theme').getBoundingClientRect();
            const langCtrl = document.querySelector('#login-language').getBoundingClientRect();
            const card = document.querySelector('#login-form').getBoundingClientRect();
            const submit = document.querySelector('#login-form button.primary');
            const submitStyle = getComputedStyle(submit);
            const cardStyle = getComputedStyle(document.querySelector('#login-form'));
            const inputStyle = getComputedStyle(document.querySelector('#login-form input[name="login"]'));
            const divider = document.querySelector('.login-divider');
            const extLinks = [...document.querySelectorAll('.external-login')];
            const methodButtons = [...document.querySelectorAll('.login-methods button')];
            return {
              overflow: document.documentElement.scrollWidth - innerWidth,
              controlsRect: controls.toJSON(),
              themeRect: themeCtrl.toJSON(),
              langRect: langCtrl.toJSON(),
              cardRect: card.toJSON(),
              submitBorder: submitStyle.borderTopColor,
              submitShadow: submitStyle.boxShadow,
              cardShadow: cardStyle.boxShadow,
              cardBg: cardStyle.backgroundColor,
              wrapBg: getComputedStyle(document.querySelector('.login-wrap')).backgroundColor,
              inputBorder: inputStyle.borderTopColor,
              dividerText: divider ? divider.textContent.trim() : '',
              extCount: extLinks.length,
              extIconsHidden: extLinks.every((a) => a.querySelector('svg')?.getAttribute('aria-hidden') === 'true'),
              methodCount: methodButtons.length,
              methodHeights: methodButtons.map((b) => b.getBoundingClientRect().height),
              activeMethodBg: getComputedStyle(methodButtons[0]).backgroundColor,
              inactiveMethodBg: getComputedStyle(methodButtons[1]).backgroundColor,
            };
          });

          const ctx = `${locale} ${theme} ${viewport.width}x${viewport.height}: ${JSON.stringify(layout)}`;
          assert.ok(layout.overflow <= 0, `登录页存在横向溢出: ${ctx}`);
          assert.ok(layout.controlsRect.left >= 0 && layout.controlsRect.right <= viewport.width + 0.5, `顶栏切换条越界: ${ctx}`);
          assert.ok(layout.themeRect.right <= layout.langRect.left + 1, `主题与语言控件水平重叠: ${ctx}`);
          assert.ok(Math.abs(layout.themeRect.top - layout.langRect.top) <= 2, `主题与语言控件未同行对齐: ${ctx}`);
          assert.ok(layout.controlsRect.bottom <= layout.cardRect.top + 1, `顶栏切换条与登录卡片碰撞: ${ctx}`);
          assert.equal(layout.methodCount, 2, ctx);
          assert.ok(layout.methodHeights.every((h) => h >= 44), `分段按钮高度不足 44px: ${ctx}`);
          assert.notEqual(layout.activeMethodBg, layout.inactiveMethodBg, `分段控制器激活块与未激活块视觉无区分: ${ctx}`);
          assert.equal(layout.dividerText, locale === 'en-US' ? 'Or continue with' : '或通过第三方登录', ctx);
          assert.equal(layout.extCount, 2, ctx);
          assert.equal(layout.extIconsHidden, true, ctx);

          if (theme === 'light') {
            assert.equal(layout.wrapBg, 'rgb(248, 250, 252)', ctx);
            assert.equal(layout.cardBg, 'rgb(255, 255, 255)', ctx);
            assert.equal(layout.submitBorder, 'rgba(0, 0, 0, 0)', `浅色主按钮应无灰边: ${ctx}`);
            assert.notEqual(layout.submitShadow, 'none', ctx);
            assert.notEqual(layout.cardShadow, 'none', `浅色卡片应有极浅微投影: ${ctx}`);
            assert.equal(layout.inputBorder, 'rgb(124, 139, 158)', `浅色 control-border 应为 #7C8B9E: ${ctx}`);
          } else {
            assert.equal(layout.wrapBg, 'rgb(11, 17, 32)', `深色底色应为 #0B1120: ${ctx}`);
            assert.equal(layout.cardBg, 'rgb(19, 28, 49)', `深色卡片表面应为 #131C31: ${ctx}`);
            assert.equal(layout.submitBorder, 'rgb(59, 130, 246)', `深色主按钮应为同色系柔和蓝边 #3B82F6: ${ctx}`);
            assert.match(layout.cardShadow, /inset/, `深色卡片应含顶部微光边: ${ctx}`);
            assert.equal(layout.inputBorder, 'rgb(107, 126, 151)', `深色 control-border 应为 #6B7E97: ${ctx}`);
          }

          // 键盘切换分段控制器 & 强制颜色模式下按钮可见轮廓
          if (locale === 'zh-CN' && viewport.width === 1440) {
            const ldapBtn = page.getByRole('button', { name: 'LDAP' });
            await ldapBtn.focus();
            await page.keyboard.press('Enter');
            assert.equal(await ldapBtn.getAttribute('aria-pressed'), 'true');
            assert.equal(await page.getByRole('button', { name: '本地账号' }).getAttribute('aria-pressed'), 'false');

            await page.emulateMedia({ forcedColors: 'active' });
            const forcedSubmit = await page.locator('#login-form button.primary').evaluate((el) => {
              const s = getComputedStyle(el);
              return { borderWidth: s.borderTopWidth, borderStyle: s.borderTopStyle };
            });
            assert.equal(forcedSubmit.borderWidth, '1px', `forced-colors 下主按钮须保留系统边框: ${JSON.stringify(forcedSubmit)}`);
            assert.equal(forcedSubmit.borderStyle, 'solid', JSON.stringify(forcedSubmit));
          }

          await page.close();
        }
      }
    }

    // 3. 应用工作台：验证深色 4 级沉静石板阶梯、危险实心按钮边框、侧栏几何图形标以及 SVG/PNG 图标真实加载
    {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
      await page.addInitScript(() => localStorage.setItem('rollbook.theme', 'dark'));
      await mountRoutes(page, { signedIn: true });
      await page.goto('http://rollbook.test/');
      await page.locator('.sidebar svg.brand-mark').waitFor({ state: 'visible' });

      assert.equal(await page.locator('.sidebar svg.brand-mark').getAttribute('aria-hidden'), 'true');
      const ladder = await page.evaluate(() => {
        const rootStyle = getComputedStyle(document.documentElement);
        return {
          bg: getComputedStyle(document.body).backgroundColor,
          sidebar: getComputedStyle(document.querySelector('.sidebar')).backgroundColor,
          section: getComputedStyle(document.querySelector('.section')).backgroundColor,
          surfaceHoverVar: rootStyle.getPropertyValue('--color-surface-hover').trim(),
          surfaceActiveVar: rootStyle.getPropertyValue('--color-surface-active').trim(),
          borderVar: rootStyle.getPropertyValue('--color-border').trim(),
          dangerBorderVar: rootStyle.getPropertyValue('--color-danger-border').trim(),
        };
      });
      assert.equal(ladder.bg, 'rgb(11, 17, 32)');
      assert.equal(ladder.sidebar, 'rgb(15, 23, 42)');
      assert.equal(ladder.section, 'rgb(19, 28, 49)');
      assert.equal(ladder.surfaceHoverVar.toUpperCase(), '#1A2540');
      assert.equal(ladder.surfaceActiveVar.toUpperCase(), '#223052');
      assert.equal(ladder.borderVar.toUpperCase(), '#24314A');
      assert.equal(ladder.dangerBorderVar.toUpperCase(), '#F08A8A');

      // 切换浅色核验侧栏底色为 #F8FAFC
      await page.locator('.top-controls .theme-toggle').click();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      const lightSidebar = await page.locator('.sidebar').evaluate((el) => getComputedStyle(el).backgroundColor);
      assert.equal(lightSidebar, 'rgb(248, 250, 252)');

      // 真实加载 icon.svg / icon-192.png / icon-512.png
      const iconProbe = await page.evaluate(async () => {
        async function loadImg(src) {
          return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve({ ok: true, w: img.naturalWidth, h: img.naturalHeight });
            img.onerror = () => resolve({ ok: false, w: 0, h: 0 });
            img.src = src;
          });
        }
        const [svgRes, svgImg, png192, png512] = await Promise.all([
          fetch('/icon.svg').then((r) => ({ status: r.status, type: r.headers.get('content-type') })),
          loadImg('/icon.svg'),
          loadImg('/icon-192.png'),
          loadImg('/icon-512.png'),
        ]);
        return { svgRes, svgImg, png192, png512 };
      });
      assert.equal(iconProbe.svgRes.status, 200);
      assert.equal(iconProbe.svgImg.ok, true);
      assert.deepEqual(iconProbe.png192, { ok: true, w: 192, h: 192 });
      assert.deepEqual(iconProbe.png512, { ok: true, w: 512, h: 512 });

      // Agent 吊销按钮实心危险边框校验（深色 #F08A8A，浅色 transparent）
      await page.locator('#nav button[data-view="agent"]').click();
      await page.getByRole('button', { name: '吊销' }).first().waitFor({ state: 'visible' });
      await page.waitForFunction(() => {
        const btn = [...document.querySelectorAll('#content button')].find((b) => b.textContent.trim() === '吊销');
        return !!btn && getComputedStyle(btn).borderTopColor === 'rgba(0, 0, 0, 0)';
      });
      await page.locator('.top-controls .theme-toggle').click();
      await page.waitForFunction(() => {
        const btn = [...document.querySelectorAll('#content button')].find((b) => b.textContent.trim() === '吊销');
        return !!btn && getComputedStyle(btn).borderTopColor === 'rgb(240, 138, 138)';
      });

      await page.close();
    }
  } finally {
    await browser.close();
  }
});
