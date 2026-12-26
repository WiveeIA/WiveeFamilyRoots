'use strict';
(async ()=>{
const $=id=>document.getElementById(id);
const mk=(tag,cls,text)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(text!==undefined)a.textContent=text;return a;};
let ctl;
function closePanel(){ $('panel').hidden=true;for(const b of document.querySelectorAll('[data-panel]'))b.setAttribute('aria-pressed',String(b.dataset.panel==='tree'));}
function panel(which){
 if(which==='tree'){closePanel();return;}
 ctl?.closePerson();
 $('panel-title').textContent={search:'Поиск',people:'Семья',discoveries:'Последние открытия'}[which];
 for(const p of ['search','people','discoveries'])$('panel-'+p).hidden=p!==which;
 $('panel').hidden=false;
 for(const b of document.querySelectorAll('[data-panel]'))b.setAttribute('aria-pressed',String(b.dataset.panel===which));
 if(which==='search')$('search-input').focus({preventScroll:true});
}
try{
 const res=await fetch('graph.json',{credentials:'omit'});
 if(!res.ok)throw Error('tree unavailable');
 const data=await res.json();
 ctl=initTree(data,{start:innerWidth<700?'home':'fit'});
 const plural = new Intl.PluralRules('ru');
 const quantity=(value,forms)=>value+' '+(forms[plural.select(value)]||forms.many);
 $('stats').textContent=[
  quantity(data.stats.persons,{one:'персона',few:'персоны',many:'персон'}),
  quantity(data.stats.relations,{one:'связь',few:'связи',many:'связей'}),
  quantity(data.stats.hypotheses,{one:'гипотеза',few:'гипотезы',many:'гипотез'})
 ].join(' · ');
 $('updated').textContent='Обновлено: '+data.updated;
 const byId=new Map(data.nodes.map(n=>[n.id,n]));
 const root=data.nodes.find(n=>n.line==='root');
 for(const line of ['father','mother']){const edge=data.edges.find(e=>e.from===root?.id && e.kind==='CHILD_OF' && byId.get(e.to)?.line===line);if(edge) $('center-'+line).addEventListener('click',()=>ctl.center(edge.to,.95));}
 for(const n of data.nodes.filter(n=>n.status!=='UNKNOWN_IDENTITY')){
  const b=mk('button','list-card');b.type='button';b.dataset.status=n.status;b.append(mk('small','',n.relation||n.role),mk('strong','',n.name||n.label));if(n.years&&n.years!=='Годы жизни не установлены')b.append(mk('small','',n.years));b.append(mk('small','tree-status-text',n.status==='HYPOTHESIS'?'Предполагаемая личность · не подтверждена':n.status==='DOCUMENTED'?'Документально подтверждено':'Со слов семьи'));
  b.addEventListener('click',()=>{closePanel();ctl.center(n.id,.95);ctl.openPerson(n.id);});$('people-list').append(b);
 }
 $('discoveries-list').append(mk('p','subtle',data.stats.unknownPositions+' незаполненных позиций предков; в числе найденных персон не учитываются.'));
 for(const x of data.discoveries){
  const el=mk('article','discovery');el.append(mk('time','',x.date),mk('h3','',x.title),mk('p','',x.text));$('discoveries-list').append(el);
 }
 const leads=data.historicalLeads||[];if(leads.length){$('historic-leads').append(mk('h3','','Исторические находки · не доказанное родство'));for(const l of leads){const el=mk('article','discovery');el.dataset.status='HYPOTHESIS';el.append(mk('small','tree-status-text','Исследовательская гипотеза'),mk('h3','',l.name||l.title),mk('p','',l.years||''));for(const detail of l.details||[])el.append(mk('p','',detail));if(l.sourceUrl==='https://pamyat-naroda.ru/heroes/memorial-chelovek_dopolnitelnoe_donesenie72428594/'){const a=mk('a','source-link',l.sourceLabel||'Публичный исторический указатель');a.href=l.sourceUrl;a.target='_blank';a.rel='noopener noreferrer';el.append(a);} $('historic-leads').append(el);}}
 $('loading').hidden=true;
 for(const b of document.querySelectorAll('[data-panel]'))b.addEventListener('click',()=>panel(b.dataset.panel));
 $('panel-close').addEventListener('click',closePanel);
 $('search-results').addEventListener('click',e=>{if(e.target.closest('[data-search-id]'))closePanel();});
 $('search-input').addEventListener('keydown',e=>{if(e.key==='Enter'&&$('person-sheet').classList.contains('is-open'))closePanel();});
 $('stage').addEventListener('pointerdown',()=>{if(!$('panel').hidden)closePanel();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('panel').hidden)closePanel();});
 window.publicTreeController=ctl;
}catch(err){
 $('loading').textContent='Не удалось открыть древо. Проверь интернет и обнови страницу.';console.warn('Tree load failed');
}
})();
