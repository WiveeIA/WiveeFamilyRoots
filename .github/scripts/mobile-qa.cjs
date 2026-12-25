const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const base=process.env.PUBLIC_URL;
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const sizes=[[320,640],[360,812],[375,812],[390,844],[412,915],[480,960]];
const checks=[];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function waitPublished(){
 const files=['index.html','app.js','style.css','tree.js','tree.css','graph.json'];
 const end=Date.now()+150000;
 while(Date.now()<end){
  try{
   const match=await Promise.all(files.map(async f=>{
    const r=await fetch(new URL(f,base),{cache:'no-store',redirect:'follow'});
    if(!r.ok||!r.url.startsWith(base))return false;
    return sha(Buffer.from(await r.arrayBuffer()))===sha(fs.readFileSync(f));
   }));
   if(match.every(Boolean))return;
  }catch{}
  await pause(10000);
 }
 throw Error('Published bytes did not match checkout in 150 s');
}
function sample(name,png){const b64=png.toString('base64');for(let i=0;i<b64.length;i+=12000)console.log('SCREENSHOT '+name+' '+(i/12000)+' '+b64.slice(i,i+12000));console.log('SCREENSHOT_SHA256 '+name+' '+sha(png)+' '+png.length);}
async function gestures(page){
 const c=page.context(),cdp=await c.newCDPSession(page);
 const rect=await page.locator('#stage').boundingBox();
 const x=rect.x+rect.width*.5,y=rect.y+Math.min(rect.height*.4,100);
 const before=await page.evaluate(()=>publicTreeController.getView());
 const tp=(x,y,id=1)=>({x,y,id,radiusX:2,radiusY:2,force:1});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tp(x,y)]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[tp(x+28,y+20)]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const after=await page.evaluate(()=>publicTreeController.getView());
 assert(Math.abs(after.x-before.x)>10,'pan x');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tp(x-20,y,1),tp(x+20,y,2)]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[tp(x-45,y,1),tp(x+45,y,2)]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const pinched=await page.evaluate(()=>publicTreeController.getView());
 assert(pinched.scale>after.scale,'pinch increase');
}
async function run(browser,w,h,mobile){
 const page=await browser.newPage({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
 const errors=[];const outside=[];page.on('pageerror',e=>errors.push(String(e)));page.on('request',req=>{if(!req.url().startsWith(base)&&!req.url().startsWith('data:'))outside.push(req.url());});
 const start=Date.now();await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.publicTreeController && document.querySelectorAll('.tree-person').length===20);
 const loadMs=Date.now()-start;
 const overflow=await page.evaluate(()=>({w:innerWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,touch:getComputedStyle(document.getElementById('stage')).touchAction,taps:[...document.querySelectorAll('.bottom-nav button,.view-controls button,.legend button,#fullscreen')].map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height])}));
 assert(overflow.scroll<=overflow.w && overflow.body<=overflow.w,'horizontal overflow');
 assert.equal(overflow.touch,'none');assert(overflow.taps.every(x=>x[0]>=47.5&&x[1]>=47.5),'nav/control tap targets');
 await page.locator('#home-view').click();const view=await page.evaluate(()=>publicTreeController.getView());assert(view.scale>=.72);
 await page.locator('[data-panel="people"]').click();await page.locator('#people-list .list-card').first().click();await page.locator('#person-sheet').waitFor({state:'visible'});
 const sheet=await page.evaluate(()=>({body:getComputedStyle(document.querySelector('#sheet-body')).fontSize,close:document.getElementById('sheet-close').getBoundingClientRect().height,view:publicTreeController.getView()}));
 assert(parseFloat(sheet.body)>=16&&sheet.close>=48);
 await page.locator('#sheet-close').click();await page.locator('#person-sheet').waitFor({state:'hidden'});
 const closed=await page.evaluate(()=>publicTreeController.getView());assert.equal(sheet.view.x,closed.x);assert.equal(sheet.view.y,closed.y);assert.equal(sheet.view.scale,closed.scale);
 await page.locator('[data-panel="search"]').click();await page.locator('#search-input').fill('дед по матери');const hit=page.locator('#search-results .tree-search-item').first();await hit.waitFor({state:'visible'});await hit.click();await page.locator('#person-sheet').waitFor({state:'visible'});await page.locator('#sheet-close').click();
 await page.locator('#fit-view').click();const fit=await page.evaluate(()=>{let stage=document.getElementById('stage').getBoundingClientRect();return [...document.querySelectorAll('.tree-person:not([hidden])')].every(e=>{let r=e.getBoundingClientRect();return r.left>=stage.left-1&&r.right<=stage.right+1&&r.top>=stage.top-1&&r.bottom<=stage.bottom+1;});});assert(fit,'fit all visible');
 if(mobile && h>w){await gestures(page);await page.locator('#home-view').click();}
 await page.locator('[data-panel="people"]').click();await page.locator('#toggle-father').click();assert.equal(await page.locator('#toggle-father').getAttribute('aria-expanded'),'false');await page.locator('#toggle-father').click();assert.equal(await page.locator('#toggle-father').getAttribute('aria-expanded'),'true');await page.locator('#panel-close').click();
 await page.locator('#home-view').click();
 assert.equal(errors.length,0,errors.join('; '));assert.equal(outside.length,0,outside.join('; '));
 if((w===360&&h===812)||(w===412&&h===915)||!mobile)sample(w+'x'+h,await page.screenshot({type:'jpeg',quality:68}));
 checks.push({width:w,height:h,mobileEmulated:mobile,loadMs,overflow:0,controls:'PASS',fit:'PASS',search:'PASS',sheetState:'PASS',collapse:'PASS',gesture:mobile&&h>w?'PASS_CDP_EMULATED':'NOT_RUN',externalRequests:0,jsErrors:0});
 await page.close();
}
(async()=>{await waitPublished();const browser=await chromium.launch({channel:'chrome',headless:true});try{for(const [w,h] of sizes){await run(browser,w,h,true);await run(browser,h,w,true);}await run(browser,1365,768,false);console.log('MOBILE_QA_RESULT '+JSON.stringify({status:'PASS',checks,realAndroid:'NOT_RUN'}));}finally{await browser.close()}})().catch(e=>{console.error('MOBILE_QA_RESULT '+JSON.stringify({status:'FAIL',checks,error:String(e),realAndroid:'NOT_RUN'}));process.exitCode=1;});
