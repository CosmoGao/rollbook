const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const {installBundle}=require('./browser.bundle.cjs');

const screenshotDir=process.env.ROLLBOOK_SCREENSHOT_DIR;
const baseline=process.env.ROLLBOOK_BASELINE==='1';

async function capture(page,theme,width,selector,state){
 const safe=selector.replace(/[^a-z-]/g,'');
 if(screenshotDir){fs.mkdirSync(screenshotDir,{recursive:true});await page.screenshot({path:path.join(screenshotDir,`${theme}-${width}-${safe}-${state}.png`)});}
 const result=await page.locator(selector).evaluate(outer=>{
  const style=getComputedStyle(outer),rect=outer.getBoundingClientRect();
  const marker=document.createElement('span');marker.style.color='var(--color-focus)';outer.append(marker);const focus=getComputedStyle(marker).color;marker.remove();
  return {border:style.borderTopWidth,color:style.borderTopColor,focus,radius:style.borderTopLeftRadius,outline:style.outlineWidth,shadow:style.boxShadow,rect:rect.toJSON(),overflow:document.documentElement.scrollWidth-innerWidth};
 });
 if(!baseline){
  assert.equal(result.border,'1px',JSON.stringify({theme,width,selector,state,result}));
  assert.equal(result.radius,'8px');
  assert.equal(result.outline,'0px');
  assert.ok(result.rect.left>=0 && result.rect.right<=width,JSON.stringify(result));
  assert.ok(result.overflow<=0,JSON.stringify(result));
  if(state==='focus'){
   assert.equal(result.color,result.focus,JSON.stringify({theme,width,selector,state,result}));
   assert.ok(result.shadow.includes('inset'),JSON.stringify({theme,width,selector,state,result}));
  }
 }
 return result;
}

test('HEADER 搜索入口、Command Palette 快捷键与主题/账户控件在浅深、宽窄视口保持单一外框和完整操作',async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const theme of ['light','dark'])for(const width of [1280,390,320]){
   const page=await browser.newPage({viewport:{width,height:800},locale:'zh-CN'});
   await page.addInitScript(value=>{if(!localStorage.getItem('rollbook.theme'))localStorage.setItem('rollbook.theme',value)},theme);
   await page.route('http://rollbook.test/**',route=>{
    const p=new URL(route.request().url()).pathname;
    if(p==='/'||p==='/search')return route.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(__dirname,'dist','index.html'))});
    if(p==='/api/auth/session')return route.fulfill({json:{login:'owner'}});
    if(p==='/api/config')return route.fulfill({json:{http_risk:false}});
    if(p==='/api/version')return route.fulfill({json:{version:'test'}});
    if(p==='/api/search')return route.fulfill({json:[{id:'host:srv',type:'host',name:'server-01',site_name:'北京家',primary_ip:'10.10.0.8'}]});
    return route.fulfill({json:[]});
   });
   await installBundle(page);await page.goto('http://rollbook.test/');
   await page.getByRole('button',{name:'稍后再说'}).click();
   // 顶栏不再包含语言与主题下拉框
   assert.equal(await page.locator('header.topbar select').count(),0);
   const search=width===1280?'button.top-search':'button.mobile-search';
   const trigger=page.locator(search);
   await trigger.waitFor({state:'visible'});
   assert.equal(await page.locator(width===1280?'button.mobile-search':'button.top-search').isVisible(),false);
   assert.equal(await trigger.locator('kbd').textContent(),'⌘K');
   await capture(page,theme,width,search,'idle');
   await trigger.hover();await capture(page,theme,width,search,'hover');
   // 通过键盘触发真实 :focus-visible（指针悬停后需键盘焦点才激活按钮的 focus-visible）
   await page.keyboard.press('Tab');
   await trigger.focus();
   assert.equal(await trigger.evaluate(el=>el===document.activeElement&&el.matches(':focus-visible')),true);
   await capture(page,theme,width,search,'focus');

   // 点击顶栏搜索入口弹出 Command Palette，Escape 关闭并回焦触发按钮
   await trigger.click();
   const palette=page.locator('.command-palette');
   await palette.waitFor({state:'visible'});
   const paletteInput=palette.locator('.command-palette-input');
   await page.waitForFunction(()=>document.activeElement===document.querySelector('.command-palette-input'));
   assert.equal(await paletteInput.evaluate(el=>el===document.activeElement),true);
   await page.keyboard.press('Escape');
   await palette.waitFor({state:'detached'});
   await page.waitForFunction(sel=>document.activeElement===document.querySelector(sel),search);
   assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);

   // Ctrl+K 与 Meta+K 均唤起悬浮 Command Palette，可输入并携带查询词进入完整搜索页
   await page.keyboard.press('Control+k');
   await palette.waitFor({state:'visible'});
   await page.waitForFunction(()=>document.activeElement===document.querySelector('.command-palette-input'));
   assert.equal(await paletteInput.evaluate(el=>el===document.activeElement),true);
   await paletteInput.fill('server');
   await palette.getByRole('option',{name:/server-01/}).waitFor();
   await palette.locator('.command-palette-full-search').click();
   await page.waitForURL('**/search');
   await page.locator('.search-box input').waitFor({state:'visible'});
   assert.equal(await page.locator('.search-box input').inputValue(),'server');

   await page.keyboard.press('Meta+k');
   await palette.waitFor({state:'visible'});
   await page.waitForFunction(()=>document.activeElement===document.querySelector('.command-palette-input'));
   assert.equal(await paletteInput.evaluate(el=>el===document.activeElement),true);
   await page.keyboard.press('Escape');
   await palette.waitFor({state:'detached'});

   // 单键主题切换图标按钮
   const toggle=page.locator('header.topbar button.theme-toggle');
   await toggle.waitFor({state:'visible'});
   const toggleBox=await toggle.boundingBox();
   const minTarget=width<768?44:36;
   assert.ok(toggleBox&&toggleBox.width>=minTarget&&toggleBox.height>=minTarget,JSON.stringify({width,toggleBox}));
   const expectedNext=theme==='light'?'dark':'light';
   await toggle.click();
   assert.equal(await page.evaluate(()=>localStorage.getItem('rollbook.theme')),expectedNext);
   assert.equal(await page.locator('html').getAttribute('data-theme'),expectedNext);
   await page.reload();
   await page.waitForFunction(expected=>document.documentElement.dataset.theme===expected,expectedNext);
   assert.equal(await page.locator('html').getAttribute('data-theme'),expectedNext);

   // 账户弹出菜单提供三态主题与语言入口
   await page.locator('header.topbar button.account-avatar').click();
   const popover=page.locator('.account-popover');
   await popover.waitFor({state:'visible'});
   assert.equal(await popover.getByRole('menuitemradio',{name:'跟随系统'}).count(),1);
   assert.equal(await popover.getByRole('menuitemradio',{name:'English'}).count(),1);
   await page.keyboard.press('Escape');

   // 强制颜色模式：HEADER 搜索入口获得系统高亮实线轮廓
   await page.locator('.search-box input').waitFor({state:'visible'});
   await page.emulateMedia({forcedColors:'active'});
   const forcedSearch=page.locator(search);
   await page.keyboard.press('Tab');
   await forcedSearch.focus();
   const forcedFocus=await forcedSearch.evaluate(el=>({
    outline:getComputedStyle(el).outlineStyle,
    offset:getComputedStyle(el).outlineOffset,
    focusVisible:el.matches(':focus-visible'),
    forcedColors:matchMedia('(forced-colors: active)').matches,
   }));
   const forcedContext=JSON.stringify({theme,width,search,forcedFocus});
   assert.equal(forcedFocus.forcedColors,true,forcedContext);
   assert.equal(forcedFocus.focusVisible,true,forcedContext);
   assert.equal(forcedFocus.outline,'solid',forcedContext);
   assert.equal(forcedFocus.offset,'0px',forcedContext);
   await page.close();
  }
 }finally{await browser.close()}
});
