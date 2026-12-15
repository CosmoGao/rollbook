const {installBundle}=require('./browser.bundle.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');

test('分层画布在真实规模下筛选、展开、访问与影响',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:720},locale:'zh-CN'});page.setDefaultTimeout(8000);
  const nodes=[{id:'location:beijing',name:'北京家',type:'location',kind:'站点'},{id:'location:xianghe',name:'香河',type:'location',kind:'站点'},{id:'location:rack',name:'主卧机柜',type:'location',kind:'机柜',parent_id:'location:beijing'}];
  for(let i=0;i<29;i++)nodes.push({id:'host:h'+i,name:i===0?'Proxmox VE '+'long-name-'.repeat(12):'主机 '+i,type:'host',kind:i===0?'物理机':i===1?'虚拟机':'NAS',ip:i===0?'10.10.0.10':i===1?'10.10.0.11':undefined,location_id:i<15?'location:rack':'location:xianghe',...(i===1?{parent_id:'host:h0'}:{})});
  for(let i=0;i<41;i++)nodes.push({id:'service:s'+i,name:i===0?'Immich':'服务 '+i,type:'service',host_id:i===0?'host:h1':'host:h'+(i%29)});
  for(let i=0;i<24;i++)nodes.push({id:'endpoint:e'+i,name:'入口 '+i,type:'endpoint',host_id:'service:s'+i,url:i===0?'https://photos.invalid':'https://example.invalid/'+i});
  const edges=Array.from({length:97},(_,i)=>({from:'service:s'+(i%41),to:'service:s'+((i+1)%41),kind:'依赖'}));
  let layersCalls=0,serviceTopologyCalls=0;
  await page.route('http://rollbook.test/**',route=>{
   const u=new URL(route.request().url()),p=decodeURIComponent(u.pathname),reply=json=>route.fulfill({json});
   if(p==='/'||p==='/topology')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'dist','index.html'))});
   if(p==='/api/auth/session')return reply({login:'owner'});if(p==='/api/config')return reply({http_risk:false});if(p==='/api/version')return reply({version:'test'});
   if(p==='/api/topology/layers'){layersCalls++;return reply({nodes,edges})}
   if(p==='/api/services/service:s0/topology'){serviceTopologyCalls++;return reply({nodes:['endpoint:e0','service:s0','host:h1','host:h0'],details:['endpoint:e0','service:s0','host:h1','host:h0'].map(id=>({id,name:nodes.find(n=>n.id===id).name,type:id.split(':')[0]})),edges:[{from:'endpoint:e0',to:'service:s0',kind:'访问'},{from:'service:s0',to:'host:h1',kind:'宿主'},{from:'host:h1',to:'host:h0',kind:'父主机'}]})}
   if(p==='/api/hosts/host:h0/impact')return reply({root:{id:'host:h0',name:'Proxmox VE',type:'host'},hosts:[{object:{id:'host:h1',name:'主机 1',type:'host'},path:['host:h0','host:h1']}],services:[{object:{id:'service:s0',name:'Immich',type:'service'},path:['host:h0','host:h1','service:s0']}],endpoints:[]});
   if(p==='/api/browse'||p==='/api/changes'||p==='/api/assets/unverified'||p==='/api/versions/outdated')return reply([]);
   return route.fulfill({status:404,json:{message:p}});
  });
  await installBundle(page);await page.goto('http://rollbook.test/topology');await page.getByRole('tab',{name:'资产分层'}).waitFor();await page.locator('.topology-flow .react-flow__node').first().waitFor();
  assert.equal(await page.locator('.topology-toolbar label').count(),3);
  for(const label of await page.locator('.topology-toolbar label').all())assert.ok(Number.parseFloat(await label.evaluate(el=>getComputedStyle(el).fontSize))>=14);
  assert.equal(layersCalls,1);assert.equal(serviceTopologyCalls,0);assert.equal(await page.locator('.topology-flow .react-flow__node').count(),2);assert.equal(await page.locator('.topology-flow .react-flow__edge').count(),1);assert.match(await page.locator('.topology-flow .react-flow__edge-text').textContent(),/站点互通.*[0-9]+/);
  fs.mkdirSync(path.join(__dirname,'screenshots'),{recursive:true});await page.screenshot({path:path.join(__dirname,'screenshots','v2ri-60-default.png')});
  await page.getByLabel('站点',{exact:true}).selectOption('location:beijing');await page.locator('.topology-flow .react-flow__node').filter({hasText:'Proxmox VE'}).waitFor();assert.equal(await page.getByText('该站点暂无资产').count(),0);await page.screenshot({path:path.join(__dirname,'screenshots','v2ri-60-beijing.png')});
  const cardScroll=page.locator('.topology-site-card').first();
  assert.equal(await cardScroll.evaluate(el=>getComputedStyle(el).overflowY),'auto');
  assert.ok(await cardScroll.evaluate(el=>el.scrollHeight>el.clientHeight));
  const viewport=page.locator('.topology-flow .react-flow__viewport');
  const zoomBefore=await viewport.getAttribute('style');
  await cardScroll.locator('header').hover();await page.mouse.wheel(0,180);
  await page.waitForFunction(()=>document.querySelector('.topology-site-card').scrollTop>0);
  assert.ok(await cardScroll.evaluate(el=>el.scrollTop)>0);
  assert.equal(await viewport.getAttribute('style'),zoomBefore);
  await cardScroll.evaluate(el=>el.scrollTop=el.scrollHeight);
  await page.locator('.content').evaluate(el=>el.scrollTop=0);
  await cardScroll.hover();await page.mouse.wheel(0,260);
  await page.waitForFunction(()=>document.querySelector('.content').scrollTop>0);
  assert.ok(await page.locator('.content').evaluate(el=>el.scrollTop)>0);
  assert.equal(await viewport.getAttribute('style'),zoomBefore);
  await cardScroll.evaluate(el=>el.scrollTop=0);
  await cardScroll.press('ArrowDown');
  assert.ok(await cardScroll.evaluate(el=>el.scrollTop)>=30);
  await cardScroll.evaluate(el=>el.scrollTop=0);
  await cardScroll.press('PageDown');
  assert.ok(await cardScroll.evaluate(el=>el.scrollTop>0&&el.scrollTop>=Math.min(el.scrollHeight-el.clientHeight-1,el.clientHeight*.8)));
  await cardScroll.press('PageUp');
  assert.equal(await cardScroll.evaluate(el=>el.scrollTop),0);
  await cardScroll.press('End');
  assert.ok(await cardScroll.evaluate(el=>el.scrollTop>=el.scrollHeight-el.clientHeight-1));
  await cardScroll.press('Home');
  assert.equal(await cardScroll.evaluate(el=>el.scrollTop),0);
  const dragBefore=await viewport.getAttribute('style');
  const box=await cardScroll.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+100);await page.mouse.down();
  await page.mouse.move(box.x+box.width/2,box.y+30,{steps:10});await page.mouse.up();
  assert.equal(await viewport.getAttribute('style'),dragBefore);
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const x=box.x+box.width/2,startY=box.y+Math.min(240,box.height-30);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y:startY}]});
  for(let step=1;step<=8;step++){
   await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y:startY-step*15}]});
   await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForFunction(()=>document.querySelector('.topology-site-card').scrollTop>0);
  assert.equal(await viewport.getAttribute('style'),dragBefore);
  await cdp.detach();
  assert.ok(await page.locator('.content').evaluate(el=>Math.abs(el.getBoundingClientRect().right-innerWidth)<2));
  await page.locator('.topology-flow .react-flow__controls-zoomin').click();
  assert.notEqual(await viewport.getAttribute('style'),zoomBefore);
  // 去除每台主机下方全宽粗框「查看」按钮；点击卡片滑出右侧检视抽屉
  assert.equal(await page.locator('.topology-host-card .ghost').count(),0);
  const hostName=page.locator('.topology-host-card .topology-host-trigger strong').first();
  assert.ok(Number.parseFloat(await hostName.evaluate(el=>getComputedStyle(el).fontSize))>=14);
  assert.equal(await hostName.evaluate(el=>getComputedStyle(el).textOverflow),'clip');
  assert.ok(await hostName.evaluate(el=>el.getBoundingClientRect().height>Number.parseFloat(getComputedStyle(el).lineHeight)));
  for(const button of await page.locator('.sidebar-foot button').all())assert.ok(Number.parseFloat(await button.evaluate(el=>getComputedStyle(el).fontSize))>=14);
  await page.locator('.topology-host-card').filter({hasText:'Proxmox VE'}).locator('.topology-expand-btn').click();
  await page.locator('.topology-host-children').filter({hasText:'主机 1'}).waitFor();await page.screenshot({path:path.join(__dirname,'screenshots','v2ri-60-expanded.png')});
  // 点击节点卡片打开右侧 Inspector Drawer，不阻塞点击切换其他节点且支持 Escape 退出
  await page.locator('.topology-host-card').filter({hasText:'Proxmox VE'}).locator('.topology-host-trigger').click();
  const inspector=page.locator('aside.topology-inspector');
  await inspector.waitFor({state:'visible'});
  assert.match(await inspector.innerText(),/Proxmox VE[\s\S]*10\.10\.0\.10/);
  await inspector.getByRole('button',{name:/主机 1/}).click();
  await inspector.getByRole('heading',{name:'主机 1'}).waitFor();
  assert.match(await inspector.innerText(),/10\.10\.0\.11/);
  await page.keyboard.press('Escape');
  await inspector.waitFor({state:'detached'});
  await cardScroll.evaluate(el=>el.scrollTop=el.scrollHeight);
  assert.ok(await cardScroll.evaluate(el=>el.scrollTop+el.clientHeight>=el.scrollHeight-1));
  const child=page.locator('.topology-host-children .topology-child-trigger').filter({hasText:'主机 1'}).first();
  assert.ok(Number.parseFloat(await child.evaluate(el=>getComputedStyle(el).fontSize))>=14);
  await child.focus();assert.equal(await child.evaluate(el=>el===document.activeElement),true);
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.locator('.content').evaluate(el=>Math.abs(el.getBoundingClientRect().right-innerWidth)<2));
  for(const label of await page.locator('.topology-toolbar label').all())assert.ok(Number.parseFloat(await label.evaluate(el=>getComputedStyle(el).fontSize))>=16);
  assert.ok(Number.parseFloat(await hostName.evaluate(el=>getComputedStyle(el).fontSize))>=16);
  assert.ok(Number.parseFloat(await child.evaluate(el=>getComputedStyle(el).fontSize))>=16);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.setViewportSize({width:1280,height:720});
  await page.getByLabel('聚焦对象').selectOption('service:s0');await page.getByRole('tab',{name:'访问链'}).click();await page.locator('.topology-flow .react-flow__node').filter({hasText:'https://photos.invalid'}).waitFor();assert.equal(serviceTopologyCalls,1);await page.screenshot({path:path.join(__dirname,'screenshots','v2ri-60-access.png')});
  await page.getByLabel('聚焦对象').selectOption('host:h0');await page.getByRole('tab',{name:'影响面'}).click();await page.locator('.topology-flow .react-flow__node').filter({hasText:'Immich'}).waitFor();await page.screenshot({path:path.join(__dirname,'screenshots','v2ri-60-impact.png')});await page.goto('http://rollbook.test/topology?focus=host%3Ah0&view=impact');await page.getByRole('tab',{name:'影响面'}).waitFor();await page.locator('.topology-flow .react-flow__node').filter({hasText:'Immich'}).waitFor();
  nodes.push({id:'location:empty',name:'空站点',type:'location',kind:'站点'});
  await page.goto('http://rollbook.test/topology');await page.getByLabel('站点',{exact:true}).selectOption('location:empty');
  const emptyCard=page.getByRole('region',{name:'空站点 站点内容'});await emptyCard.waitFor();
  assert.ok(await emptyCard.evaluate(el=>el.scrollHeight<=el.clientHeight));
 }finally{await browser.close()}
});
