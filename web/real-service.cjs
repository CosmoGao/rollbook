const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { chromium } = require('playwright');

// 每个浏览器用例独享真实进程、临时库和随机登录凭据。
module.exports = async function withService(shots, run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rollbook-browser-'));
  const binary = path.join(dir, 'rollbook');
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
    const auth = await page.request.post(base + '/api/auth/login', { data: { login: 'owner', password } });
    assert.equal(auth.status(), 200);
    const headers = {
      'X-CSRF-Token': (await page.context().cookies()).find((c) => c.name === 'rollbook_csrf').value,
    };
    await run({ page, base, headers, binary, dir, button, shot });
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
};
