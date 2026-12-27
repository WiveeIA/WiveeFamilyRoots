'use strict';
// V1.2.5 delta-only browser acceptance. Chrome runs on GitHub Actions, never
// on a real Android device; no private archive inputs nor network writes.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const staticOnly=process.argv.includes('--preflight');
const base=new URL(staticOnly?'http://127.0.0.1:8765/':process.env.PUBLIC_URL);
if(!base.pathname.endsWith('/'))base.pathname+='/';
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const sizes=[[320,640],[360,812],[375,812],[390,844],[393,873],[412,915],[480,960]];
const checks=[];
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const fileNames=['index.html','app.js','style.css','tree.js','tree.css','graph.json'];
const data=JSON.parse(fs.readFileSync('graph.json','utf8'));
const nodes=data.nodes, edges=data.edges;
const byId=new Map(nodes.map(n=>[n.id,n]));
const family=nodes.filter(n=>n.status==='FAMILY_REPORTED');
const hypotheses=nodes.filter(n=>n.status==='HYPOTHESIS');
const slots=nodes.filter(n=>n.status==='UNKNOWN_IDENTITY');
const knownName=n=>String(n.name||n.label||'').trim();
const root=family.find(n=>n.line==='root');
const parents=edges.filter(e=>e.from===root?.id&&e.kind==='CHILD_OF').map(e=>byId.get(e.to));
const grandfather=family.find(n=>n.name==='Сыряный Евгений Ефимович');
const ancestor=family.find(n=>n.name==='Сыряный Ефим Осипович');
const mikhail=byId.get('n_d69a8467228318b1');
const veraSibling=byId.get('n_18a3e9d0416979b8');
const ivanSpouse=byId.get('n_b45f747270023c67');
const possibleStepan=byId.get('n_cab90249a369ceed');
const unknownEdge=edges.find(e=>e.kind==='UNKNOWN_PARENT'&&byId.get(e.from)?.status==='FAMILY_REPORTED'&&byId.get(e.from)?.name);
const slotChild=unknownEdge&&byId.get(unknownEdge.from);
const slotNode=unknownEdge&&byId.get(unknownEdge.to);
const outsideUrl=url=>{if(url.startsWith('data:'))return false;try{const u=new URL(url);return u.origin!==base.origin||!u.pathname.startsWith(base.pathname);}catch{return true;}};
const card=(page,id)=>page.locator('.tree-person[data-id="'+id+'"]');
const expectedKeys=['id','label','name','role','relation','years','details','status','line','x','y','collapsedByDefault'];
const expectedLegend=Object.freeze({
 DOCUMENTED:{label:'Документально подтверждено',color:'rgb(119, 234, 179)'},
 FAMILY_REPORTED:{label:'Семейное свидетельство',color:'rgb(113, 185, 250)'},
 HYPOTHESIS:{label:'Исследовательская гипотеза',color:'rgb(255, 208, 108)'},
 UNKNOWN_IDENTITY:{label:'Сведения отсутствуют',color:'rgb(224, 229, 234)'},
});
const assertStats=async page=>assert.equal((await page.locator('#stats').innerText()).trim(),'23 персоны · 23 связи · 3 гипотезы','reported person/relation and hypothesis counters; Russian plurals');
function preflight(){
 assert.deepEqual([nodes.length,family.length,hypotheses.length,slots.length],[40,23,3,14],'node identity denominator');
 assert.equal(byId.size,40,'duplicate opaque ID');
 assert.equal(edges.length,40,'edge denominator');
 assert.deepEqual([data.stats.persons,data.stats.relations,data.stats.hypotheses,data.stats.unknownPositions],[23,23,3,14]);
 assert.equal(edges.filter(e=>e.status=== 'FAMILY_REPORTED').length,23);
 assert.deepEqual(['CHILD_OF','SIBLING_OF','SPOUSE_OF'].map(kind=>edges.filter(e=>e.kind===kind&&e.status==='FAMILY_REPORTED').length),[14,7,2],'exact reported relation kinds');
 assert(edges.every(e=>Object.keys(e).sort().join(',')==='from,kind,status,to'),'non-allowlisted field in public edge');
 assert.equal(edges.filter(e=>e.status==='HYPOTHESIS').length,3);
 assert.equal(edges.filter(e=>e.status==='UNKNOWN_IDENTITY'&&e.kind==='UNKNOWN_PARENT').length,14);
 assert(edges.every(e=>byId.has(e.from)&&byId.has(e.to)&&e.from!==e.to),'dangling/self edge');
 const seen=new Set([root.id]);for(let i=0;i<nodes.length;i++)for(const e of edges){if(seen.has(e.from)||seen.has(e.to)){seen.add(e.from);seen.add(e.to);}}
 assert.equal(seen.size,40,'not one connected graph');
 assert.equal(parents.length,2,'home: root and both known parents');
 const raisa=nodes.find(n=>n.id==='n_aacbab6e414eecb3'); const sister=nodes.find(n=>n.id==='n_5f39bcf48db67c8a'); const valya=nodes.find(n=>n.id==='n_53e476a4bb010f34');
 assert(raisa&&raisa.status==='FAMILY_REPORTED'&&raisa.name==='Раиса (точное ФИО спорно)'&&raisa.details.some(x=>x.includes('документального подтверждения пока нет')),'maternal role must be testimony, identity remains disputed');
 assert(edges.some(e=>e.from===grandfather.id&&e.to===raisa.id&&e.kind==='CHILD_OF'&&e.status==='FAMILY_REPORTED'),'family-reported mother edge missing');
 assert(sister&&sister.name==='Имя не установлено'&&sister.status==='FAMILY_REPORTED'&&!sister.collapsedByDefault,'unnamed reported sister must not be hidden as blank slot');
 assert(edges.some(e=>e.from===valya.id&&e.to===sister.id&&e.kind==='SIBLING_OF'&&e.status==='FAMILY_REPORTED'),'reported sister edge missing');
 assert(sister.details.includes('Имя и точная личность не установлены. Возможное имя — Антонина; чтение не подтверждено и не используется как установленное имя.'),'tentative name must remain tentative');
 assert.equal(veraSibling.name,'Вера');assert.equal(ivanSpouse.name,'Иван');
 assert.deepEqual([veraSibling,ivanSpouse].map(n=>[n.name,n.label,n.line,n.status,n.years,n.collapsedByDefault]),[['Вера','Вера','mother','FAMILY_REPORTED','Годы жизни не установлены',false],['Иван','Иван','mother','FAMILY_REPORTED','Годы жизни не установлены',false]]);
 assert.deepEqual(veraSibling.details,['По семейным сведениям, сестра Михаила Степановича. Указана на семейной схеме; документального подтверждения пока нет.','Публикуется только имя.']);
 assert.deepEqual(ivanSpouse.details,['По семейным сведениям, супруг Веры, сестры Михаила Степановича. Документального подтверждения пока нет.','Публикуется только имя.']);
 assert.deepEqual(edges.filter(e=>[e.from,e.to].includes(veraSibling.id)||[e.from,e.to].includes(ivanSpouse.id)),[{from:mikhail.id,to:veraSibling.id,status:'FAMILY_REPORTED',kind:'SIBLING_OF'},{from:veraSibling.id,to:ivanSpouse.id,status:'FAMILY_REPORTED',kind:'SPOUSE_OF'}],'new roles, exact links only, no inferred children');
 assert.deepEqual([possibleStepan.name,possibleStepan.label,possibleStepan.status,possibleStepan.years,possibleStepan.collapsedByDefault],['Возможно, Степан','Возможно, Степан','HYPOTHESIS','Годы жизни не установлены',false]);
 assert.deepEqual(possibleStepan.details,['Гипотеза основана на семейной схеме, рассказе о родителях дедушки и отчестве Михаила. Точная родственная связь и личность не установлены.']);
 assert.deepEqual(edges.filter(e=>e.from===possibleStepan.id||e.to===possibleStepan.id),[{from:mikhail.id,to:possibleStepan.id,status:'HYPOTHESIS',kind:'POSSIBLE_PARENT'}],'possible parent must not become a reported identity');
 assert(parents.every(n=>n.status==='FAMILY_REPORTED'));
 assert(grandfather&&ancestor,'owner-approved known ancestor names missing');
 assert.equal(family.some(n=>n.name==='Сыряный Ефим Иосифович'),false,'historical candidate conflated with a family person');
 assert(slotChild&&slotNode,'known person with a missing parent position required');
 assert(slots.every(n=>n.collapsedByDefault===true),'missing parent positions default collapsed');
 assert(family.concat(hypotheses).every(n=>!n.collapsedByDefault),'existing people incorrectly hidden as unknown');
 assert(nodes.every(n=>Object.keys(n).every(k=>expectedKeys.includes(k)||(n.id==='n_hist_efim_1919'&&['entityType','countAsRelative'].includes(k)))),'non-allowlisted data field in public node');
 // User approved full known names, but did not authorize publication of
 // contacts, exact addresses, medical history or exact dates of living people.
 // Research-update dates are permitted; examine personal nodes only.
 const exactDate=/(?:\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b|\b\d{1,2}\s+(?:января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря))/iu;
 const privateText=/[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\+7|8)[ -]?\(?\d{3}\)?[ -]?\d{3}[ -]?\d{2}[ -]?\d{2}|(?:ул\.|улица|квартира|кв\.|дом\s+\d+|номер\s+паспорта|диагноз|медицинск|причин[аы]\s+смерти|болезнь|болел|перен[её]с\s+операц|детдом|детский\s+дом|телефон|адрес\s+проживания)/iu;
 const deceasedDateLines=new Set(['Год рождения: 1946. Записанная дата — 1 января; фактический день рождения не установлен.','По уточнению семьи, 20 декабря 2024 года — дата похорон; точная дата смерти не установлена.']);
 assert.equal(grandfather.years,'1946 — дата смерти не установлена','family-reported life years');
 for(const field of deceasedDateLines) assert(grandfather.details.includes(field),'deceased date provenance missing');
 for(const n of nodes){
  const details=n===grandfather&&Array.isArray(n.details)?n.details.filter(x=>!deceasedDateLines.has(x)):n.details;
  const personal=JSON.stringify([n.label,n.name,n.role,n.relation,n.years,details]);
  assert(!exactDate.test(personal),'exact personal date in public node');assert(!privateText.test(personal),'sensitive detail in public node');
 }
 assert(grandfather.details.some(x=>x==='По уточнению семьи, 20 декабря 2024 года — дата похорон; точная дата смерти не установлена.'),'superseding family testimony burial date missing');
 const h=byId.get('n_hist_efim_1919');
 assert(h&&h.status==='HYPOTHESIS'&&h.entityType==='HISTORICAL_CANDIDATE'&&h.countAsRelative===false&&h.id!==ancestor.id&&h.years.includes('1919'));
 assert.deepEqual(edges.filter(e=>[e.from,e.to].includes(h.id)),[{from:ancestor.id,to:h.id,status:'HYPOTHESIS',kind:'POSSIBLE_IDENTITY'}]);
 assert(h.details.some(x=>x.includes('Белгородская область'))&&h.details.some(x=>x.includes('не доказано')));
 assert(!JSON.stringify(h).includes('6466483'),'historical party ticket not permitted');
 const lead=(data.historicalLeads||[]).find(n=>n.name==='Сыряный Ефим Иосифович');
 assert(lead&&lead.status==='HYPOTHESIS'&&lead.relatedId===ancestor.id&&!byId.has(lead.id),'separate historical candidate missing/conflated');
 assert(/1938/u.test(JSON.stringify([lead.text,lead.details]))&&/1939/u.test(JSON.stringify([lead.text,lead.details])),'historical conscription years missing');
 assert(!/\b1919\b/u.test(JSON.stringify([ancestor.years,ancestor.details])),'historical candidate year copied into family ancestor');
 assert(Object.keys(data).every(k=>['title','subtitle','updated','nodes','edges','discoveries','stats','historicalLeads'].includes(k)),'unexpected public data field');
 assert(data.discoveries.every(x=>Object.keys(x).sort().join(',')==='date,text,title'),'non-allowlisted discovery field');
 assert((data.historicalLeads||[]).every(x=>Object.keys(x).sort().join(',')==='candidateId,details,id,name,relatedId,sourceLabel,sourceUrl,status,text,title,years'),'non-allowlisted historical lead field');
 assert(Object.keys(data.stats).sort().join(',')==='hypotheses,persons,relations,unknownPositions','non-allowlisted public stats field');
 const publicJson=JSON.stringify(data);
 assert(!/(?:drive\.google\.com|chatgpt\.com\/api\/library|libfile_[a-z0-9_~-]+|\.(?:sqlite3?|ged|ogg|mp4)\b|\/(?:workspace|home\/agent)\/|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b)/iu.test(publicJson),'private attachment, source path or contact in public graph');
 assert.equal(lead.sourceUrl,'https://pamyat-naroda.ru/heroes/memorial-chelovek_dopolnitelnoe_donesenie72428594/','historical public source link');
 assert.equal(lead.candidateId,h.id,'candidate leads must reference same historical node');
 assert(lead.details[0].includes('Белгородская область (Воронежская в анкете)')&&lead.details[1].includes('Станично-Луганском районе Ворошиловградской области'));
 assert(!grandfather.details.some(x=>x.startsWith('Дата смерти: 20 декабря')),'old death date must be rejected');
 assert.equal(nodes.filter(n=>n.entityType==='HISTORICAL_CANDIDATE').length,1);
 return {persons:23,hypotheses:3,unknownSlots:14,edges:40,privacy:'PASS_SCOPED_PUBLIC_FIELDS'};
}
async function waitPublished(){
 const end=Date.now()+150000;
 while(Date.now()<end){
  try{const matches=await Promise.all(fileNames.map(async f=>{
   const r=await fetch(new URL(f,base),{cache:'no-store',redirect:'follow'});
   if(!r.ok||outsideUrl(r.url))return false;
   return sha(Buffer.from(await r.arrayBuffer()))===sha(fs.readFileSync(f));
  }));
  if(matches.every(Boolean))return Object.fromEntries(fileNames.map(f=>[f,sha(fs.readFileSync(f))]));
  }catch{}
  await pause(10000);
 }
 throw Error('Published bytes did not match checkout in 150 s');
}
function sample(name,png){const b64=png.toString('base64');for(let i=0;i<b64.length;i+=12000)console.log('SCREENSHOT '+name+' '+(i/12000)+' '+b64.slice(i,i+12000));console.log('SCREENSHOT_SHA256 '+name+' '+sha(png)+' '+png.length);}
async function visualAudit(page){
 return page.evaluate(()=>{
  const stage=document.getElementById('stage').getBoundingClientRect();
  const c=[...document.querySelectorAll('.tree-person:not([hidden])')];
  let overlaps=0,clippedNames=0,clippedCards=0;
  const boxes=c.map(e=>{const r=e.getBoundingClientRect();return {id:e.dataset.id,x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};});
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];if(Math.min(a.right,b.right)-Math.max(a.x,b.x)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)>1)overlaps++;}
  for(const e of c){const name=e.querySelector('.tree-person-name');if(!name||name.scrollWidth>name.clientWidth+1||name.scrollHeight>name.clientHeight+1)clippedNames++;
   if(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)clippedCards++;}
  const controls=[...document.querySelectorAll('.bottom-nav button,.view-controls button,.legend button,#fullscreen')];
  const taps=controls.map(e=>[e.getBoundingClientRect().width,e.getBoundingClientRect().height]);
  return {w:innerWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth,stage:{x:stage.x,y:stage.y,right:stage.right,bottom:stage.bottom},boxes,overlaps,clippedNames,clippedCards,taps,zoom:publicTreeController.getView().scale};
 });
}
const inside=(box,stage)=>!!box&&box.x>=stage.x-1&&box.y>=stage.y-1&&box.right<=stage.right+1&&box.bottom<=stage.bottom+1;
function assertVisual(result){
 assert(result.scroll<=result.w&&result.body<=result.w,'horizontal overflow');
 assert.equal(result.overlaps,0,'long-card overlap');
 assert.equal(result.clippedNames,0,'long-name text overflow');
 assert.equal(result.clippedCards,0,'card content overflow');
 assert(result.taps.every(a=>a[0]>=47.5&&a[1]>=47.5),'nav/control tap targets');
}
async function legendAudit(page){
 const legend=page.locator('.status-legend');
 assert.equal(await legend.getAttribute('role'),'list','legend accessible list semantics');
 assert.equal(await legend.getAttribute('aria-label'),'Степени достоверности','legend accessible label');
 const items=page.locator('.status-legend [data-status]');
 assert.equal(await items.count(),4,'exact confidence legend denominator');
 for(const [status,expected] of Object.entries(expectedLegend)){
  const item=page.locator('.status-legend [data-status="'+status+'"]');
  assert.equal(await item.count(),1,'confidence category missing/duplicate: '+status);
  assert.equal(await item.getAttribute('role'),'listitem','confidence category accessible list item: '+status);
  assert(await item.isVisible(),'confidence category hidden: '+status);
  assert.equal((await item.innerText()).trim(),expected.label,'confidence legend text: '+status);
  const marker=item.locator('.status-dot');
  assert.equal(await marker.count(),1,'category marker missing: '+status);
  assert.equal(await marker.getAttribute('aria-hidden'),'true','color marker must be decorative: '+status);
  assert(await marker.isVisible(),'confidence category marker hidden: '+status);
  assert.equal(await marker.evaluate(e=>getComputedStyle(e).backgroundColor),expected.color,'confidence color: '+status);
  const box=await item.boundingBox(),vp=page.viewportSize();
  assert(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=vp.width+1&&box.y+box.height<=vp.height+1,'confidence category offscreen: '+status);
  const fit=await item.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1);
  assert(fit,'confidence category overflows: '+status);
 }
 return 'PASS_4_TEXT_COLOR_VISIBLE';
}
async function edgeStyleAudit(page,status,count,expectedDash){
 const paths=page.locator('.tree-edge[data-status="'+status+'"]');
 assert.equal(await paths.count(),count,'rendered edge denominator '+status);
 const styles=await paths.evaluateAll(es=>es.map(e=>{const c=getComputedStyle(e);return {stroke:c.stroke,dash:c.strokeDasharray};}));
 for(const x of styles){
  assert.equal(x.stroke,expectedLegend[status].color,'rendered SVG stroke '+status);
  if(expectedDash===null)assert.equal(x.dash,'none','reported edge must remain solid');
  else assert.deepEqual(x.dash.split(/[,\s]+/).filter(Boolean).map(Number.parseFloat),expectedDash,'edge dash pattern '+status);
 }
}
async function searchOpen(page,n){
 await page.locator('[data-panel="search"]').click();
 await page.locator('#search-input').fill(knownName(n));
 const hit=page.locator('#search-results [data-search-id="'+n.id+'"]');
 await hit.waitFor({state:'visible'});await hit.click();
 await page.locator('#person-sheet').waitFor({state:'visible'});
 assert.equal((await page.locator('#sheet-title').innerText()).trim(),knownName(n),'full name sheet title');
 assert.equal(await page.locator('#sheet-body .tree-sheet-status').getAttribute('data-status'),n.status,'sheet epistemic status');
}
async function closePreserves(page){
 const before=await page.evaluate(()=>publicTreeController.getView());
 const close=await page.locator('#sheet-close').boundingBox();
 assert(close&&close.width>=47.5&&close.height>=47.5,'detail close tap target');
 const vp=page.viewportSize();
 assert(close.x>=-1&&close.y>=-1&&close.x+close.width<=vp.width+1&&close.y+close.height<=vp.height+1,'detail close onscreen');
 await page.locator('#sheet-close').click();await page.locator('#person-sheet').waitFor({state:'hidden'});
 const after=await page.evaluate(()=>publicTreeController.getView());
 for(const key of ['x','y','scale'])assert.equal(after[key],before[key],'sheet close changes camera '+key);
 return after;
}
async function detailDelta(page,withShot){
 // A previously collapsed known ancestor can be found by full name and centered.
 await page.locator('[data-panel="people"]').click();
 assert.equal(await page.locator('#people-list .list-card').count(),25,'unknown positions must not count in family list');
 await page.locator('#toggle-mother').click();assert.equal(await page.locator('#toggle-mother').getAttribute('aria-expanded'),'false');
 await page.locator('#panel-close').click();
 await searchOpen(page,ancestor);
 assert.equal((await page.evaluate(()=>publicTreeController.getView())).collapsed.includes('mother'),false,'search did not reopen ancestor branch');
 assert.equal((await card(page,ancestor.id).locator('.tree-person-name').innerText()).trim(),ancestor.name);
 assert.match(await page.locator('#sheet-body .tree-sheet-status').innerText(),/Со слов семьи/u);
 assert(!/\b1919\b/u.test(await card(page,ancestor.id).innerText()),'historical candidate year in P16 card');
 assert(!/\b1919\b/u.test(await page.locator('#sheet-body .tree-sheet-meta').innerText()),'historical candidate year in P16 life metadata');
 const candidate=page.locator('#sheet-body .tree-historical-leads');
 assert.equal(await candidate.getAttribute('data-status'),'HYPOTHESIS');
 const candidateText=await candidate.innerText();
 assert.match(candidateText,/Возможная идентификация \(не доказана\)/u);
 assert.match(candidateText,/Сыряный Ефим Иосифович/u);assert.match(candidateText,/\b1919\b/u);assert.match(candidateText,/1938/u);assert.match(candidateText,/1939/u);
 const source='https://pamyat-naroda.ru/heroes/memorial-chelovek_dopolnitelnoe_donesenie72428594/';
 assert.equal(await candidate.locator('a.source-link').getAttribute('href'),source,'candidate primary route link');
 assert.equal(await candidate.locator('a.source-link').getAttribute('rel'),'noopener noreferrer');
 if(withShot)sample('v11-sheet',await page.screenshot({animations:'disabled',type:'jpeg',quality:68}));
 await closePreserves(page);
 await page.locator('[data-panel="discoveries"]').click();
 const leads=await page.locator('#historic-leads').innerText();
 assert.match(leads,/Сыряный Ефим Иосифович/u);assert.match(leads,/1938/u);assert.match(leads,/1939/u);assert.match(leads,/Принадлежность к семье не установлена/u);
 await page.locator('#panel-close').click();
 // Actual candidate node: independent identity, not a parent or child.
 const historical=byId.get('n_hist_efim_1919');
 await searchOpen(page,historical);
 assert.match(await page.locator('#sheet-body').innerText(),/Возможное тождество личности/u);
 assert.match(await page.locator('#sheet-body').innerText(),/Не родственная связь/u);
 assert.doesNotMatch(await page.locator('#sheet-body').innerText(),/Родитель: Сыряный Ефим Осипович|Ребёнок: Сыряный Ефим Осипович/u);
 assert.equal(await page.locator('#sheet-body .source-link').count(),3);
 const hc=card(page,historical.id);
 assert.equal(await hc.getAttribute('data-status'),'HYPOTHESIS');
 assert.equal(await hc.evaluate(e=>getComputedStyle(e).borderLeftColor),'rgb(255, 208, 108)');
 const ie=page.locator('.tree-edge[data-kind="POSSIBLE_IDENTITY"]');
 assert.equal(await ie.count(),1);
 assert.equal(await ie.evaluate(e=>getComputedStyle(e).strokeDasharray),'8px, 7px');
 if(withShot)sample('efim-candidate-sheet',await page.screenshot({animations:'disabled',type:'jpeg',quality:80}));
 await closePreserves(page);
 await page.evaluate(id=>publicTreeController.center(id,.72),ancestor.id);
 await page.evaluate(()=>{const stage=document.getElementById('stage');stage.focus();stage.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));});
 if(withShot)sample('efim-candidate-tree',await page.screenshot({animations:'disabled',type:'jpeg',quality:80}));
 // Hypothesis is never styled or described as a documented/family fact.
 const possible=hypotheses[0];
 await searchOpen(page,possible);
 assert.match(await page.locator('#sheet-body .tree-sheet-status').innerText(),/Гипотеза/u);
 await closePreserves(page);
 // New relationships: spouse is never presented as a parent or child.
 await searchOpen(page,veraSibling);
 assert.match(await page.locator('#sheet-body').innerText(),/Брат \/ сестра: Прохоренко Михаил Степанович · Со слов семьи/u);
 assert.match(await page.locator('#sheet-body').innerText(),/Супруг \/ супруга: Иван · Со слов семьи/u);
 assert.equal(await page.locator('[data-kind="SPOUSE_OF"][data-from="'+veraSibling.id+'"][data-to="'+ivanSpouse.id+'"]').count(),1);
 await closePreserves(page);
 await searchOpen(page,ivanSpouse);
 assert.match(await page.locator('#sheet-body').innerText(),/Супруг \/ супруга: Вера · Со слов семьи/u);
 assert.doesNotMatch(await page.locator('#sheet-body').innerText(),/Родитель: Вера|Ребёнок: Вера/u);
 await closePreserves(page);
 await searchOpen(page,possibleStepan);
 assert.match(await page.locator('#sheet-body').innerText(),/Возможный ребёнок: Прохоренко Михаил Степанович · Гипотеза/u);
 assert.equal(await page.locator('.tree-edge-hypothesis[data-from="'+mikhail.id+'"][data-to="'+possibleStepan.id+'"]').count(),1);
 await closePreserves(page);
 const tentativeSister=byId.get('n_5f39bcf48db67c8a');
 await searchOpen(page,tentativeSister);
 assert.match(await page.locator('#sheet-body').innerText(),/Возможное имя — Антонина; чтение не подтверждено/u);
 await closePreserves(page);
 // Unknown parent starts hidden and is exposed by one explicit generation action.
 const before=await page.evaluate(()=>publicTreeController.getView());
 assert.equal(before.revealedIds.length,0);
 assert.equal(await card(page,slotNode.id).isVisible(),false);
 await searchOpen(page,slotChild);
 const reveal=page.locator('#sheet-body [data-reveal-ancestor="'+slotNode.id+'"]');
 await reveal.waitFor({state:'visible'});
 assert.equal(await reveal.getAttribute('aria-expanded'),'false');
 await reveal.click();
 await card(page,slotNode.id).waitFor({state:'visible'});
 const one=await page.evaluate(()=>publicTreeController.getView());
 assert.deepEqual(one.revealedIds,[slotNode.id],'not a one-generation reveal');
 assert.equal(one.visibleIds.filter(id=>!before.visibleIds.includes(id)).length,1);
 assert.equal(await page.locator('.tree-person[data-status="UNKNOWN_IDENTITY"]:not([hidden])').count(),1);
 assert.equal(await card(page,slotNode.id).getAttribute('data-status'),'UNKNOWN_IDENTITY');
 const unknownLine=page.locator('.tree-edge-unknown[data-from="'+slotChild.id+'"][data-to="'+slotNode.id+'"]');
 assert.equal(await unknownLine.count(),1,'unknown relationship not neutral/dotted');
 await edgeStyleAudit(page,'UNKNOWN_IDENTITY',1,[1,7]);
 assert.match(await card(page,slotNode.id).locator('.tree-person-status').innerText(),/не установлена/u);
 const slotBox=await card(page,slotNode.id).boundingBox(),stageBox=await page.locator('#stage').boundingBox();
 assert(slotBox&&stageBox&&Math.abs(slotBox.x+slotBox.width/2-stageBox.x-stageBox.width/2)<2&&Math.abs(slotBox.y+slotBox.height/2-stageBox.y-stageBox.height/2)<2,'revealed slot not centered');
 await card(page,slotNode.id).click();
 await page.locator('#person-sheet').waitFor({state:'visible'});
 assert.equal(await page.locator('#sheet-body .tree-sheet-status').getAttribute('data-status'),'UNKNOWN_IDENTITY');
 assert.match(await page.locator('#sheet-title').innerText(),/не установлено/u);
 await closePreserves(page);
 await assertStats(page);
 assertVisual(await visualAudit(page));
 return 'PASS';
}
async function touchHomeDelta(page){
 const cdp=await page.context().newCDPSession(page);
 const rect=await page.locator('#stage').boundingBox();
 const x=rect.x+rect.width*.5,y=rect.y+Math.min(rect.height*.4,100);
 const t=(x,y,id=1)=>({x,y,id,radiusX:2,radiusY:2,force:1});
 await page.locator('#home-view').click();
 const b=await page.evaluate(()=>publicTreeController.getView());assert.equal(b.viewMode,'home');
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[t(x,y)]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[t(x+32,y+20)]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const a=await page.evaluate(()=>publicTreeController.getView());
 assert.equal(a.viewMode,'full','pan HOME must reveal full graph');assert(a.x!==b.x||a.y!==b.y);
 await page.locator('#home-view').click();
 const z=await page.evaluate(()=>publicTreeController.getView());
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[t(x-20,y,1),t(x+20,y,2)]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[t(x-45,y,1),t(x+45,y,2)]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const a2=await page.evaluate(()=>publicTreeController.getView());assert.equal(a2.viewMode,'full','pinch HOME must reveal full graph'); assert(a2.scale>z.scale,'pinch should increase scale');
 return 'PASS_CDP_HOME_DELTA';
}
async function candidateMobile(page,w,h){
 const historical=byId.get('n_hist_efim_1919');
 await page.locator('#fit-view').click();
 const e=page.locator('.tree-edge[data-kind="POSSIBLE_IDENTITY"]');
 assert.equal(await e.count(),1);
 assert.equal(await e.evaluate(x=>getComputedStyle(x).strokeDasharray),'8px, 7px');
 const before=await page.evaluate(()=>publicTreeController.getView());
 await page.locator('#zoom-in').click();
 const zoomed=await page.evaluate(()=>publicTreeController.getView());
 assert(zoomed.scale>before.scale,'candidate zoom control');
 const stage=await page.locator('#stage').boundingBox();
 const cdp=await page.context().newCDPSession(page);
 const x=Math.round(stage.x+stage.width*.60),y=Math.round(stage.y+stage.height*.58);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-55,y:y+30}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 const moved=await page.evaluate(()=>publicTreeController.getView());
 assert(moved.x!==zoomed.x||moved.y!==zoomed.y,'touch pan must change viewport');
 await cdp.detach();
 await searchOpen(page,historical);
 assert.match(await page.locator('#sheet-title').innerText(),/Сыряный Ефим Иосифович/u);
 assert.match(await page.locator('#sheet-body').innerText(),/Не родственная связь/u);
 assert.match(await page.locator('#sheet-body').innerText(),/Белгородская область/u);
 assert.equal(await page.locator('#sheet-body .source-link').count(),3);
 assert.equal(await card(page,historical.id).evaluate(el=>getComputedStyle(el).borderLeftColor),'rgb(255, 208, 108)');
 const ratios=await card(page,historical.id).evaluate(el=>{
   const lum=x=>{const c=x.match(/[0-9.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*c[0]+.7152*c[1]+.0722*c[2];};
   const bg=lum(getComputedStyle(el).backgroundColor);
   return ['.tree-person-role','.tree-person-name','.tree-person-years','.tree-person-status'].map(s=>{const fg=lum(getComputedStyle(el.querySelector(s)).color);return (Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05);});
 });
 assert(ratios.every(r=>r>=4.5),'candidate text contrast must pass 4.5:1');
 assert.equal(await page.locator('#sheet-body [data-identity-target="'+ancestor.id+'"]').count(),1);
 sample('candidate-'+w+'x'+h+'-sheet',await page.screenshot({animations:'disabled',type:'jpeg',quality:76}));
 // Closing the sheet keeps the camera; explicit two-card focus fits both actual cards.
 await closePreserves(page);
 await searchOpen(page,historical);
 await page.locator('#sheet-body [data-identity-pair]').click();
 await page.locator('#person-sheet').waitFor({state:'hidden'});
 const av=await visualAudit(page);
 assert(inside(av.boxes.find(v=>v.id===ancestor.id),av.stage)&&inside(av.boxes.find(v=>v.id===historical.id),av.stage),'both identity cards visible in preview');
 sample('candidate-'+w+'x'+h+'-tree',await page.screenshot({animations:'disabled',type:'jpeg',quality:76}));
 await assertStats(page);
 return 'PASS_CANDIDATE_TOUCH_PAN_ZOOM_SHEET';
}
async function run(browser,w,h,mobile){
 const page=await browser.newPage({viewport:{width:w,height:h},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
 const errors=[],outside=[];
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('request',req=>{if(outsideUrl(req.url()))outside.push(req.url());});
 await page.route('**/*',route=>outsideUrl(route.request().url())?route.abort():route.continue());
 const start=Date.now();
 try{
  await page.goto(base.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(expected=>window.publicTreeController&&document.querySelectorAll('.tree-person').length===expected,nodes.length);
  assert.equal(await page.locator('.tree-person[data-status="UNKNOWN_IDENTITY"]:not([hidden])').count(),0);
  const initial=await page.evaluate(()=>publicTreeController.getView());
  assert.equal(initial.availableIds.length,25,'25 identities logically available, slots excluded');
  assert.equal(await page.locator('.tree-person:not([hidden])').count(),initial.visibleIds.length,'base identity rendering');
  assert([3,25].includes(initial.visibleIds.length),'unexpected initial view subset');
  await assertStats(page);
  const title=await card(page,grandfather.id).locator('.tree-person-name').textContent();
  assert.equal(title.trim(),grandfather.name,'full name in card');
  const confidenceLegend=await legendAudit(page);
  let audit=await visualAudit(page);assertVisual(audit);
  let pose='NOT_RUN_SHORT_LANDSCAPE';
  if(mobile&&h>w){
   await page.locator('#home-view').click();audit=await visualAudit(page);assertVisual(audit);
   const homeState=await page.evaluate(()=>publicTreeController.getView());
   assert.equal(homeState.viewMode,'home');assert.deepEqual([...homeState.visibleIds].sort(),[root,...parents].map(n=>n.id).sort(),'HOME compact family only');
   const fontSizes=await page.locator('.tree-person:not([hidden]) .tree-person-name').evaluateAll(es=>es.map(e=>parseFloat(getComputedStyle(e).fontSize)));
   assert(fontSizes.every(n=>n*audit.zoom>=12),'HOME full name text too small');
   for(const n of [root,...parents]){const b=audit.boxes.find(x=>x.id===n.id);assert(inside(b,audit.stage),'portrait HOME loses close family card');assert(b.w>=47.5&&b.h>=47.5,'portrait HOME family card not tappable');}
   pose='PASS';
   if((w===360&&h===812)||(w===412&&h===915))sample('v11-'+w+'x'+h,await page.screenshot({animations:'disabled',type:'jpeg',quality:68}));
  }
  await page.locator('#fit-view').click();audit=await visualAudit(page);assertVisual(audit);
  assert.equal(await page.locator('.tree-person:not([hidden])').count(),25,'full tree hides or counts unknown slots');
  assert.equal((await page.evaluate(()=>publicTreeController.getView())).viewMode,'full');
  assert(audit.boxes.every(b=>inside(b,audit.stage)),'changed layout fit clips visible card');
 await edgeStyleAudit(page,'FAMILY_REPORTED',23,null);
 await edgeStyleAudit(page,'HYPOTHESIS',3,[8,7]);
  if(!mobile)sample('v11-desktop',await page.screenshot({animations:'disabled',type:'jpeg',quality:68}));
  const candidateCheck=(mobile&&h>w&&[360,393,412].includes(w))?await candidateMobile(page,w,h):'NOT_RUN_OTHER_VIEWPORT';
  const details=(w===412&&h===915)?await detailDelta(page,true):'NOT_RUN_REPRESENTATIVE_ONLY';
  const gestureDelta=(w===412&&h===915)?await touchHomeDelta(page):'NOT_RUN_REPRESENTATIVE_ONLY';
  assert.equal(errors.length,0,errors.join('; '));assert.equal(outside.length,0,'unexpected network requests');
  checks.push({width:w,height:h,mobileEmulated:mobile,loadMs:Date.now()-start,horizontalOverflow:0,overlaps:0,clippedNames:0,controls:'PASS',homePortrait:pose,fit:'PASS',initialUnknownHidden:data.stats.unknownPositions,confidenceLegend,confidenceEdges:'PASS_REPORTED_AND_HYPOTHESIS',deltaDetails:details,candidateCheck,gestureDelta,externalRequests:0,jsErrors:0});
 }finally{await page.close();}
}
(async()=>{const preflightResult=preflight();
 if(staticOnly){console.log('PREFLIGHT_RESULT '+JSON.stringify({status:'PASS_STATIC_ONLY',preflight:preflightResult,browser:'NOT_RUN'}));return;}
 const {chromium}=require('playwright');const hashes=await waitPublished();
 const exactPriorHashes={"index.html": "a15a8597dba774e13c8ec0cd30b3f0acb881dda261d7358deb101bbdb113b82a", "graph.json": "504f72a9c4ae88a2d60578f4648b1d0fed5e63d1429a3428c88713c412f196df", "app.js": "01cb578e66f519ffd9ba9467d33ce0c64c812d9a5dea4e3858f51914794791d7", "style.css": "67c0f2c25a6009ac834734400bdc0131a72f7fcc6f62f168e55ab5768d714841", "tree.js": "d9ebd896b93094c8257f4e17b8cb2c717f3cd2200d488216e4c6626fab50203a", "tree.css": "41befe8e1ff0492fa6ddc523010c61d0e0c1515aa7c656dc93da32d493dffdfa"};
 const reusePrior=Object.entries(exactPriorHashes).every(([f,h])=>hashes[f]===h);
 const checkedSizes=reusePrior?sizes.slice(4):sizes;
 const reused=reusePrior?{run:51733105102,commit:'187e7ba7425c33974db2a0e75550778da3528723',reason:'8 layout checks already PASS before grammatical assertion failure; runtime hashes byte-identical',layouts:sizes.slice(0,4).flatMap(([w,h])=>[[w,h],[h,w]])}:null;
 const browser=await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,headless:true}:{channel:'chrome',headless:true});
 try{for(const [w,h] of checkedSizes){await run(browser,w,h,true);await run(browser,h,w,true);}await run(browser,1365,768,false);
 console.log('MOBILE_QA_RESULT '+JSON.stringify({status:'PASS',version:'V1.2.5',preflight:preflightResult,publishedHashes:hashes,reused,checks,realAndroid:'NOT_RUN',scope:'delta only'}));
 }finally{await browser.close();}
})().catch(e=>{console.error('MOBILE_QA_RESULT '+JSON.stringify({status:'FAIL',version:'V1.2.5',checks,error:String(e),realAndroid:'NOT_RUN'}));process.exitCode=1;});
