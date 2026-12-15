const {installBundle}=require('./browser.bundle.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

test('390px 搜索、查看详情、复制 IP、退出，页面没有横向溢出',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN'});
  await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:'http://localhost:8910'});
  const page=await context.newPage();
  const host={id:'host:box',type:'host',name:'测试主机',status:'在用',fields:{kind:'物理机',mgmt_url:'https://example.invalid/'+ 'long'.repeat(60)}};
  const hostSummary={...host,kind:'物理机',site_id:'location:site',site_name:'北京宅机房',primary_ip:'192.0.2.126'};
  const ip={id:'ip:box',type:'ip',name:'192.0.2.126',fields:{address:'192.0.2.126',host_id:'host:box'}};
  let signedOut=false;
  await page.route('http://localhost:8910/**',route=>{
   const u=new URL(route.request().url()),p=decodeURIComponent(u.pathname);
   if(p==='/')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'dist','index.html'))});
   if(p==='/manifest.webmanifest')return route.fulfill({contentType:'application/manifest+json',body:fs.readFileSync(path.join(__dirname,'dist','manifest.webmanifest'))});
   const reply=json=>route.fulfill({json});
   if(p==='/api/auth/session')return reply({login:'owner'});
   if(p==='/api/auth/logout'){signedOut=true;return reply({})}
   if(p==='/api/config')return reply({allow_insecure_http:false,http_risk:false});
   if(p==='/api/version')return reply({version:'test',commit:'test'});
   if(p==='/api/browse'){const t=u.searchParams.get('type');return reply(t==='location'?[{id:'location:site',type:'location',name:'北京宅机房',kind:'站点'}]:t==='host'?[hostSummary]:[])}
   if(p==='/api/search')return reply([host]);
   if(p==='/api/assets/host:box')return reply(host);
   if(p==='/api/assets/ip:box')return reply(ip);
   if(p==='/api/hosts/host:box/inventory')return reply({ips:['ip:box'],hosts:[],services:[]});
   if(p==='/api/assets/host:box/detail')return reply({object:host,notes:[],credentials:[],changes:[],referenced_by:[]});
   return route.fulfill({status:404,json:{message:'unexpected '+p}});
  });
  await installBundle(page);await page.goto('http://localhost:8910/');
  await page.getByRole('button',{name:'打开菜单'}).click();await page.locator('.account-avatar[title=owner]').waitFor();await page.locator('.mobile-drawer button').filter({hasText:'资产'}).click();
  // 390px 主机列表：筛选栏与「列表/树」自然换行不悬空，窄屏响应式卡片行含名称/状态/类型/站点/等宽 IP 与快捷复制
  await page.getByRole('tab',{name:'主机'}).click();
  const hostCard=page.locator('.catalog-table tbody tr.card').first();
  await hostCard.waitFor();
  const narrowGeometry=await page.evaluate(()=>{
   const fields=document.querySelector('.filter-fields').getBoundingClientRect();
   const switcher=document.querySelector('.view-switch').getBoundingClientRect();
   const card=document.querySelector('.catalog-table tbody tr.card').getBoundingClientRect();
   return {
    switcherBelowFields:switcher.top>=fields.bottom-1,
    switcherWidth:switcher.width,
    cardRight:card.right,
    overflow:document.documentElement.scrollWidth-innerWidth,
   };
  });
  assert.equal(narrowGeometry.switcherBelowFields,true,`390px 列表/树悬空错位: ${JSON.stringify(narrowGeometry)}`);
  assert.ok(narrowGeometry.switcherWidth>=260,`390px 列表/树未对齐撑开: ${JSON.stringify(narrowGeometry)}`);
  assert.ok(narrowGeometry.cardRight<=390&&narrowGeometry.overflow<=0,`390px 卡片行截断或溢出: ${JSON.stringify(narrowGeometry)}`);
  assert.match(await hostCard.innerText(),/测试主机[\s\S]*物理机[\s\S]*北京宅机房[\s\S]*192\.0\.2\.126/);
  await hostCard.getByRole('button',{name:'复制 192.0.2.126'}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'192.0.2.126');
  assert.equal(await page.getByRole('heading',{name:'资产维护'}).count(),1);
  await page.locator('#mobile-search').click();
  const palette=page.locator('.command-palette');
  await palette.waitFor({state:'visible'});
  await palette.locator('.command-palette-input').fill('126');
  await palette.getByRole('option',{name:/测试主机/}).waitFor();
  await palette.locator('.command-palette-full-search').click();
  await page.waitForURL('**/search');
  await page.locator('.search-box').waitFor();
  await page.getByText('测试主机').first().waitFor();
  await page.locator('.card').first().click();
  await page.getByText('192.0.2.126').first().waitFor();
  await page.getByRole('button',{name:'复制 192.0.2.126'}).first().click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),'192.0.2.126');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const manifest=await page.evaluate(async()=>{const r=await fetch('/manifest.webmanifest');return r.json()});
  assert.equal(manifest.display,'standalone');
  assert.equal(manifest.icons.length,2);
  await page.locator('.account-avatar').click();await page.getByRole('menuitem',{name:'退出登录'}).click();
  await page.locator('#login-form').waitFor({state:'visible'});
  assert.equal(signedOut,true);
 }finally{await browser.close()}
});
