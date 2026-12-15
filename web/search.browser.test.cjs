const {installBundle}=require('./browser.bundle.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

test('Command Palette 实时搜索并跳转完整搜索页：首卡不拉伸、类型筛选芯片、等宽 IP 复制且安全外链',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1280,height:720}});page.setDefaultTimeout(5000);
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copied=text}}}));
  const hits=[{id:'ip:immich',type:'ip',name:'172.20.2.22',status:'在用',site_id:'location:beijing',site_name:'北京家',host_id:'host:immich',host_name:'Immich 虚拟机',primary_ip:'172.20.2.22',services:['Immich'],endpoints:['https://photos.example.invalid/']},{id:'endpoint:bad',type:'endpoint',name:'危险入口',status:'在用',endpoints:['javascript:alert(1)']}];
  await page.route('http://rollbook.test/**',route=>{
   const u=new URL(route.request().url()),p=decodeURIComponent(u.pathname),reply=json=>route.fulfill({json});
   if(p==='/'||p==='/search')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'dist','index.html'))});
   if(p==='/api/auth/session')return reply({login:'owner'});
   if(p==='/api/config')return reply({allow_insecure_http:false,http_risk:false});
   if(p==='/api/version')return reply({version:'test',commit:'test'});
   if(p==='/api/browse')return reply([{id:'location:beijing',type:'location',name:'北京家',fields:{kind:'站点'}}]);
   if(p==='/api/search')return reply(hits);
   return reply([]);
  });
  await installBundle(page);await page.goto('http://rollbook.test/');
  await page.locator('button.top-search').waitFor({state:'visible'});
  // Ctrl+K 唤起 Command Palette，实时展示检索结果并可携带关键词进入完整搜索页
  await page.keyboard.press('Control+k');
  const palette=page.locator('.command-palette');
  await palette.waitFor({state:'visible'});
  await palette.locator('.command-palette-input').fill('172.20.2.22');
  await palette.getByRole('option',{name:/172\.20\.2\.22/}).waitFor();
  assert.match(await palette.getByRole('option',{name:/172\.20\.2\.22/}).innerText(),/IP 地址[\s\S]*北京家[\s\S]*172\.20\.2\.22/);
  await palette.locator('.command-palette-full-search').click();
  await page.waitForURL('**/search');
  await page.locator('.search-box input').waitFor({state:'visible'});
  assert.equal(await page.locator('.search-box input').inputValue(),'172.20.2.22');
  assert.equal((await page.locator('.search-box button[type="submit"]').innerText()).trim(),'搜索');
  await page.locator('.search-answer').first().getByText('北京家').waitFor();
  const first=page.locator('.search-answer').first(),second=page.locator('.search-answer').nth(1);
  assert.match(await first.innerText(),/Immich 虚拟机.*Immich.*photos\.example\.invalid/s);
  // 首卡不跨两列拉伸，与第二卡等宽
  const firstBox=await first.boundingBox(),secondBox=await second.boundingBox();
  assert.ok(firstBox&&secondBox&&Math.abs(firstBox.width-secondBox.width)<=2,`首卡被异常拉伸: ${JSON.stringify({firstBox,secondBox})}`);
  // 等宽 IP 与紧凑复制图标按钮点击不误打开详情
  await first.getByRole('button',{name:'复制 172.20.2.22'}).click();
  assert.equal(await page.evaluate(()=>window.__copied),'172.20.2.22');
  assert.equal(new URL(page.url()).pathname,'/search');
  // 动态类型筛选芯片
  const chips=page.locator('.search-type-filters button');
  assert.equal(await chips.count(),3);
  await page.locator('.search-type-filters').getByRole('button',{name:/访问入口/}).click();
  assert.equal(await page.locator('.search-answer').count(),1);
  await page.locator('.search-type-filters').getByRole('button',{name:/全部/}).click();
  assert.equal(await page.locator('.search-answer').count(),2);
  assert.equal((await page.locator('.top-search-label').innerText()).trim(),'172.20.2.22');
  assert.equal(await page.locator('a[href="https://photos.example.invalid/"]').count(),1);
  assert.equal(await page.locator('a[href^="javascript:"]').count(),0);
  assert.equal(await page.getByText('试试搜索').count(),0);
  if(process.env.ROLLBOOK_SCREENSHOT_DIR){fs.mkdirSync(process.env.ROLLBOOK_SCREENSHOT_DIR,{recursive:true});await page.screenshot({path:path.join(process.env.ROLLBOOK_SCREENSHOT_DIR,'v2ri-64-search-ip.png')})}
 }finally{await browser.close()}
});
