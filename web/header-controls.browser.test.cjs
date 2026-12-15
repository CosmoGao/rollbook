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
  const child=[...outer.querySelectorAll('input,select,button')].map(el=>{const s=getComputedStyle(el);return {border:s.borderTopWidth,outline:s.outlineStyle==='none'?'0px':s.outlineWidth,offset:s.outlineOffset,rect:el.getBoundingClientRect().toJSON()}});
  const marker=document.createElement('span');marker.style.color='var(--color-focus)';outer.append(marker);const focus=getComputedStyle(marker).color;marker.remove();
  return {border:style.borderTopWidth,color:style.borderTopColor,focus,radius:style.borderTopLeftRadius,outline:style.outlineWidth,children:child,rect:rect.toJSON(),overflow:document.documentElement.scrollWidth-innerWidth};
 });
 if(!baseline){
  assert.equal(result.border,'1px',JSON.stringify({theme,width,selector,state,result}));
  assert.equal(result.radius,'8px');
  assert.equal(result.outline,'0px');
  assert.ok(result.rect.left>=0 && result.rect.right<=width,JSON.stringify(result));
  assert.ok(result.overflow<=0,JSON.stringify(result));
  for(const child of result.children){assert.equal(child.border,'0px',JSON.stringify({theme,width,selector,state,result}));assert.equal(child.outline,'0px',JSON.stringify({theme,width,selector,state,result}));assert.ok(child.rect.left>=result.rect.left-0.1 && child.rect.right<=result.rect.right+0.1,JSON.stringify(result));}
  if(state==='focus'||state==='input'||state==='open'||state==='submit-focus')assert.equal(result.color,result.focus,JSON.stringify({theme,width,selector,state,result}));
 }
 return result;
}

test('HEADER 搜索与主题/账户控件在浅深、宽窄视口保持单一外框和完整操作',async()=>{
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
    return route.fulfill({json:[]});
   });
   await installBundle(page);await page.goto('http://rollbook.test/');
   await page.getByRole('button',{name:'稍后再说'}).click();
   // 顶栏不再包含语言与主题下拉框
   assert.equal(await page.locator('header.topbar select').count(),0);
   const search=width===1280?'form.top-search':'form.mobile-search';
   const form=page.locator(search),input=form.locator('input');
   await form.waitFor({state:'visible'});
   assert.equal(await page.locator(width===1280?'form.mobile-search':'form.top-search').isVisible(),false);
   if(width===1280)assert.equal(await form.locator('kbd').textContent(),'⌘K');
   await capture(page,theme,width,search,'idle');
   await form.hover();await capture(page,theme,width,search,'hover');
   await input.focus();
   assert.equal(await input.evaluate(el=>el===document.activeElement),true);
   await capture(page,theme,width,search,'focus');
   await input.fill('很长的搜索内容'.repeat(30));
   await capture(page,theme,width,search,'input');
   if(width!==1280){
    await form.locator('button[type="submit"]').focus();
    await capture(page,theme,width,search,'submit-focus');
   }
   await input.fill('server');await input.press('Enter');
   await page.waitForURL('**/search');
   await page.keyboard.press('Control+k');
   await page.waitForFunction(()=>document.activeElement===document.querySelector('.search-box input'));
   assert.equal(await page.locator('.search-box input').evaluate(el=>el===document.activeElement),true);
   await page.keyboard.press('Meta+k');
   await page.waitForFunction(()=>document.activeElement===document.querySelector('.search-box input'));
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
   // 搜索页挂载时会自动聚焦页面搜索框，先等它完成，再检查 HEADER 的焦点环。
   await page.locator('.search-box input').waitFor({state:'visible'});
   await page.emulateMedia({forcedColors:'active'});
   const forcedSearch=page.locator(search);
   await forcedSearch.locator('input').focus();
   const forcedFocus=await forcedSearch.evaluate(el=>({
    outline:getComputedStyle(el).outlineStyle,
    offset:getComputedStyle(el).outlineOffset,
    active:document.activeElement?.outerHTML,
    focusWithin:el.matches(':focus-within'),
    forcedColors:matchMedia('(forced-colors: active)').matches,
   }));
   const forcedContext=JSON.stringify({theme,width,search,forcedFocus});
   assert.equal(forcedFocus.forcedColors,true,forcedContext);
   assert.equal(forcedFocus.focusWithin,true,forcedContext);
   assert.equal(forcedFocus.outline,'solid',forcedContext);
   assert.equal(forcedFocus.offset,'0px',forcedContext);
   await page.close();
  }
 }finally{await browser.close()}
});
