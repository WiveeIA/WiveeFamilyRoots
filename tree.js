/* Standalone family-tree interaction layer. All displayed values come from the supplied public data. */
(function (global) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  function initTree(data, options = {}) {
    const $ = id => document.getElementById(id);
    const stage = $('stage'), world = $('world'), edgeLayer = $('edges'), nodeLayer = $('nodes');
    const app = $('app'), sheet = $('person-sheet'), sheetTitle = $('sheet-title'), sheetBody = $('sheet-body'), sheetClose = $('sheet-close');
    const search = $('search-input'), searchResults = $('search-results');
    if (!stage || !world || !edgeLayer || !nodeLayer) throw new Error('Tree requires #stage, #world, #edges and #nodes');
    if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new TypeError('Invalid public tree data');
    if (stage._treeController) return stage._treeController;
    const abort = new AbortController();
    const on = (el, name, cb, opts = {}) => { if (el) el.addEventListener(name, cb, { ...opts, signal: abort.signal }); };
    const text = value => String(value == null ? '' : value);
    const STATUS_LABELS = Object.freeze({FAMILY_REPORTED:'Со слов семьи',DOCUMENTED:'Подтверждено документом',HYPOTHESIS:'Гипотеза',UNKNOWN_IDENTITY:'Личность не установлена'});
    const statusOf = value => Object.prototype.hasOwnProperty.call(STATUS_LABELS,value) ? value : 'UNKNOWN_IDENTITY';
    const labelStatus = value => STATUS_LABELS[statusOf(value)];
    function displayName(n) {
      if (statusOf(n.status)==='UNKNOWN_IDENTITY') return 'Имя не установлено';
      const value=Object.prototype.hasOwnProperty.call(n,'name') ? n.name : n.label;
      return text(value).trim() || 'Имя не опубликовано';
    }
    function displayRole(n) { return text(n.relation || n.role || branchLabel(n.line)); }
    function displayYears(n) {
      if(n.status==='UNKNOWN_IDENTITY')return '';
      const v=n.years;
      if(typeof v==='number'||typeof v==='string'){const value=text(v).trim();return value.toLocaleLowerCase('ru')==='годы жизни не установлены'?'':value;}
      if(v&&typeof v==='object'&&!Array.isArray(v)) {
        const a=text(v.birth??v.from??v.start).trim(),b=text(v.death??v.to??v.end).trim();
        return a&&b?`${a} – ${b}`:a||b;
      }
      if(Array.isArray(v))return v.filter(x=>typeof x==='number'||typeof x==='string').map(text).join(' – ');
      return '';
    }
    function detailRows(n){
      const rows=[];
      const append=(item,label='')=>{
        if(typeof item==='string'||typeof item==='number'){const v=text(item).trim();if(v)rows.push({label,value:v});return;}
        if(item&&typeof item==='object'&&!Array.isArray(item)){
          const l=typeof item.label==='string'?item.label:typeof item.title==='string'?item.title:label;
          const v=item.value??item.text??item.description;if(typeof v==='string'||typeof v==='number')append(v,l);
        }
      };
      if(Array.isArray(n.details))n.details.forEach(v=>append(v));
      else if(n.details&&typeof n.details==='object'){
        const names={birth:'Рождение',death:'Смерть',burial:'Захоронение',place:'Место',notes:'Примечание',source:'Источник'};
        for(const [key,label] of Object.entries(names))if(n.details[key]!=null){const v=n.details[key];if(Array.isArray(v))v.forEach(x=>append(x,label));else append(v,label);}
      }
      if(Array.isArray(n.facts))n.facts.forEach(v=>append(v));
      return rows;
    }
    const branchLabel = value => value === 'father' ? 'Отцовская линия' : value === 'mother' ? 'Материнская линия' : 'Семья';
    const normalize = value => text(value).toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
    const byId = new Map(), cards = new Map(), geometry = new Map(), measured = new Map();
    const collapsed = new Set(), revealed = new Set();
    const nodes = data.nodes.filter(n => n && n.id != null && Number.isFinite(n.x) && Number.isFinite(n.y));
    for (const n of nodes) byId.set(String(n.id), n);
    const root = nodes.find(n => n.line === 'root' && statusOf(n.status)!=='UNKNOWN_IDENTITY') || nodes[0];
    const idOf=n=>String(n.id);
    const startsHidden=n=>statusOf(n.status)==='UNKNOWN_IDENTITY'||n.collapsedByDefault===true;
    const eligible=n=>!startsHidden(n)||revealed.has(idOf(n));
    const ancestors=n=>data.edges.filter(e=>String(e.from)===idOf(n)&&['CHILD_OF','UNKNOWN_PARENT','POSSIBLE_PARENT'].includes(e.kind)).map(e=>({edge:e,node:byId.get(String(e.to))})).filter(v=>v.node&&v.node!==n);
    const edgeStatus=(edge,a,b)=>edge.kind==='UNKNOWN_PARENT'||statusOf(edge.status)==='UNKNOWN_IDENTITY'||statusOf(a.status)==='UNKNOWN_IDENTITY'||statusOf(b.status)==='UNKNOWN_IDENTITY'?'UNKNOWN_IDENTITY':statusOf(edge.status);
    const MIN = 0.055, MAX = 2.6, DRAG = 7;
    let tx = 0, ty = 0, scale = 1, activeId = null, previousFocus = null, fallbackFull = false;
    let userMoved=false,didInitialize=false,size={w:0,h:0},focusMode=false;
    const focusIds=new Set();
    let resizeObserver = null, frame = 0, lastPointerEnd = 0;
    const pointerMap = new Map();
    let gesture = null, touchSequence = false;
    const clamp = (v, min = MIN, max = MAX) => Math.min(max, Math.max(min, v));
    function el(tag, cls, value) { const result = document.createElement(tag); if (cls) result.className = cls; if (value !== undefined) result.textContent = text(value); return result; }
    function local(event) { const r = stage.getBoundingClientRect(); return {x:event.clientX - r.left, y:event.clientY - r.top}; }
    function viewport() { return {w:stage.clientWidth, h:stage.clientHeight}; }
    function apply() {
      world.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
      stage.dataset.zoom = String(Math.round(scale * 100));
      const level = $('zoom-level'); if (level) level.textContent = `${Math.round(scale * 100)}%`;
      const plus = $('zoom-in'), minus = $('zoom-out');
      if (plus) plus.disabled = scale >= MAX - .001;
      if (minus) minus.disabled = scale <= MIN + .001;
    }
    function visible(n) { return eligible(n)&&!collapsed.has(n.line); }
    function rendered(n){return visible(n)&&(!focusMode||focusIds.has(idOf(n)));}
    function cardSize(n) { const c=cards.get(idOf(n));return {w:c?.offsetWidth||measured.get(idOf(n))?.w||216,h:c?.offsetHeight||measured.get(idOf(n))?.h||110}; }
    function pos(n){return geometry.get(idOf(n))||n;}
    function refreshVisibility(){for(const n of nodes){const c=cards.get(idOf(n));if(c)c.hidden=!rendered(n);}}
    // Respect supplied generation coordinates where possible. Measure real, unscaled
    // cards; add clearance if long text or an unexpectedly dense row would overlap.
    function layoutCards(){
      const rows=new Map();
      for(const n of nodes){const key=n.y;if(!rows.has(key))rows.set(key,[]);rows.get(key).push(n);}
      let previousBottom=-Infinity;
      for(const [baseY,row] of [...rows].sort((a,b)=>a[0]-b[0])){
        const half=Math.max(...row.map(n=>cardSize(n).h/2));
        const y=Math.max(baseY,previousBottom+42+half);previousBottom=y+half;
        let right=-Infinity;
        for(const n of row.sort((a,b)=>a.x-b.x)){
          const halfWidth=cardSize(n).w/2;const x=Math.max(n.x,right+34+halfWidth);right=x+halfWidth;
          geometry.set(idOf(n),{x,y});const c=cards.get(idOf(n));if(c){c.style.left=`${x}px`;c.style.top=`${y}px`;}
        }
      }
    }
    function familyNodes(){return root?[...new Set([root,...ancestors(root).filter(v=>visible(v.node)&&v.edge.kind==='CHILD_OF').map(v=>v.node)])]:[];}
    function updateFocusGeometry(){
      if(!focusMode||!root)return;
      const {w,h}=viewport(),parents=familyNodes().filter(n=>n!==root),landscape=w>h*1.35&&h<340;
      focusIds.clear();for(const n of [root,...parents])focusIds.add(idOf(n));
      const count=parents.length+1, gap=16;
      // In portrait, two compact parent cards fit at readable type size, with
      // the main person centered below. In short landscape, use a single row.
      const smallWidth=Math.max(112,Math.min(216,Math.floor((w-(landscape?40:32)-gap*(landscape?count-1:Math.max(0,parents.length-1)))/(landscape?count:Math.max(1,parents.length)))));
      for(const n of nodes){const c=cards.get(idOf(n));if(!c)continue;c.style.width=focusIds.has(idOf(n))?(n===root&&!landscape?'216px':`${smallWidth}px`):'';}
      refreshVisibility();
      const update=(n,x,y)=>{geometry.set(idOf(n),{x,y});const c=cards.get(idOf(n));c.style.left=`${x}px`;c.style.top=`${y}px`;};
      const rootSize=cardSize(root);
      if(landscape){
        const ordered=parents.length>1?[parents[0],root,...parents.slice(1)]:[root,...parents];
        for(let i=0;i<ordered.length;i++)update(ordered[i],(i-(ordered.length-1)/2)*(smallWidth+gap),0);
      }else if(!parents.length)update(root,0,0);
      else{
        const maxH=Math.max(...parents.map(n=>cardSize(n).h));
        for(let i=0;i<parents.length;i++)update(parents[i],(i-(parents.length-1)/2)*(smallWidth+gap),0);
        update(root,0,maxH/2+rootSize.h/2+(h<340?24:42));
      }
    }
    function syncFocusLabel(){
      stage.dataset.viewMode=focusMode?'home':'full';
      const label=$('tree-view-label');if(label){label.textContent=focusMode?'Ближайшая семья':'Полное древо';label.hidden=false;}
      $('home-view')?.setAttribute('aria-pressed',String(focusMode));$('fit-view')?.setAttribute('aria-pressed',String(!focusMode));
    }
    function leaveFocus(){
      if(!focusMode)return;
      const anchor=root&&pos(root),sx=anchor?tx+anchor.x*scale:tx,sy=anchor?ty+anchor.y*scale:ty;
      focusMode=false;focusIds.clear();syncFocusLabel();for(const c of cards.values())c.style.width='';refreshVisibility();refreshGeometry();
      if(root){const r=pos(root);tx=sx-r.x*scale;ty=sy-r.y*scale;}syncFocusLabel();apply();
    }
    function refreshGeometry(){
      for(const n of nodes){const c=cards.get(idOf(n));if(c?.offsetWidth&&c.offsetHeight)measured.set(idOf(n),{w:c.offsetWidth,h:c.offsetHeight});}
      layoutCards();if(focusMode)updateFocusGeometry();renderEdges();
    }
    function render() {
      edgeLayer.replaceChildren(); nodeLayer.replaceChildren(); cards.clear();
      for (const n of nodes) {
        const id = String(n.id), c = el('button', `tree-person tree-line-${n.line === 'father' || n.line === 'mother' ? n.line : 'root'}`);
        c.type = 'button'; c.dataset.id = id; c.dataset.status = statusOf(n.status); if(n.entityType==='HISTORICAL_CANDIDATE')c.dataset.entityType=n.entityType;
        c.style.left = `${n.x}px`; c.style.top = `${n.y}px`;
        const name=displayName(n),role=displayRole(n),years=displayYears(n);
        c.setAttribute('aria-label', [name,role,years,branchLabel(n.line),labelStatus(n.status)].filter(Boolean).join(', '));
        c.setAttribute('aria-haspopup', 'dialog');
        c.append(el('span', 'tree-person-role', role), el('span', 'tree-person-name', name));
        if(years)c.append(el('span','tree-person-years',years));
        c.append(el('span', 'tree-person-status', labelStatus(n.status)));
        // Synchronous measurement before paint; hidden slots never appear in the initial viewport.
        nodeLayer.append(c); cards.set(id, c);
      }
      for(const n of nodes){const c=cards.get(idOf(n));measured.set(idOf(n),{w:c.offsetWidth||216,h:c.offsetHeight||110});}
      refreshVisibility();refreshGeometry();
    }
    function renderEdges() {
      edgeLayer.replaceChildren();
      for (const edge of data.edges) {
        const a = byId.get(String(edge.from)), b = byId.get(String(edge.to));
        if(!a||!b||!rendered(a)||!rendered(b)||a===b)continue;
        const ac=cardSize(a),bc=cardSize(b),ap=pos(a),bp=pos(b),dx=bp.x-ap.x,dy=bp.y-ap.y;
        let x1, y1, x2, y2, d;
        // Attach to the nearest appropriate card side, using right angles for a legible tree.
        if (!['SIBLING_OF', 'SPOUSE_OF','POSSIBLE_IDENTITY'].includes(edge.kind) && Math.abs(dy) > 0) {
          const sign = dy >= 0 ? 1 : -1;
          x1=ap.x;y1=ap.y+sign*ac.h/2;x2=bp.x;y2=bp.y-sign*bc.h/2;
          const mid = (y1 + y2) / 2;
          d = `M ${x1} ${y1} V ${mid} H ${x2} V ${y2}`;
        } else {
          const sign = dx >= 0 ? 1 : -1;
          x1=ap.x+sign*ac.w/2;y1=ap.y;x2=bp.x-sign*bc.w/2;y2=bp.y;
          const mid = (x1 + x2) / 2;
          d = `M ${x1} ${y1} H ${mid} V ${y2} H ${x2}`;
        }
        const p = document.createElementNS(NS, 'path');
        const status=edgeStatus(edge,a,b);
        p.setAttribute('d',d);p.dataset.from=idOf(a);p.dataset.to=idOf(b);p.dataset.status=status;p.dataset.kind=edge.kind;
        p.setAttribute('class', `tree-edge ${status==='UNKNOWN_IDENTITY'?'tree-edge-unknown':status==='HYPOTHESIS'?'tree-edge-hypothesis':status==='DOCUMENTED'?'tree-edge-documented':edge.kind==='SIBLING_OF'?'tree-edge-sibling':'tree-edge-reported'}`);
        const line = a.line === 'root' ? b.line : a.line;
        if (line === 'father' || line === 'mother') p.dataset.line = line;
        p.setAttribute('aria-hidden', 'true'); edgeLayer.append(p);
      }
    }
    function setScaleAt(next, x, y) {
      next = clamp(next); const ratio = next / scale;
      tx = x - (x - tx) * ratio; ty = y - (y - ty) * ratio; scale = next; apply();
    }
    function fitNodes(onscreen,mark=true,maxScale=1.25) {
      const {w,h}=viewport();if(!w||!h||!onscreen.length)return false;
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for(const n of onscreen){const s=cardSize(n),p=pos(n);left=Math.min(left,p.x-s.w/2);right=Math.max(right,p.x+s.w/2);top=Math.min(top,p.y-s.h/2);bottom=Math.max(bottom,p.y+s.h/2);}
      const margin=focusMode?Math.min(14,w*.04,h*.04):Math.min(34,w*.07,h*.07);
      scale = clamp(Math.min((w-2*margin)/Math.max(1,right-left),(h-2*margin)/Math.max(1,bottom-top),maxScale));
      tx = w/2 - (left+right)/2*scale; ty = h/2 - (top+bottom)/2*scale;
      if (mark) userMoved = true; didInitialize = true; apply(); return true;
    }
    function fit(mark=true){leaveFocus();return fitNodes(nodes.filter(visible),mark);}
    function center(id, nextScale = null, mark = true) {
      const n=byId.get(String(id));if(!n||!eligible(n))return false;
      leaveFocus();
      if(!visible(n)) setBranchCollapsed(n.line, false, false);
      const {w,h} = viewport(); if (!w || !h) return false;
      if (nextScale != null) scale = clamp(nextScale);
      const p=pos(n);tx=w/2-p.x*scale;ty=h/2-p.y*scale;
      if (mark) userMoved = true; didInitialize = true; apply(); return true;
    }
    function centerIdentity(id){
      const edge=data.edges.find(e=>e.kind==='POSSIBLE_IDENTITY'&&(String(e.from)===String(id)||String(e.to)===String(id)));
      if(!edge)return false;
      const pair=[byId.get(String(edge.from)),byId.get(String(edge.to))];
      if(pair.some(n=>!n||!eligible(n)))return false;
      leaveFocus();
      for(const n of pair)if(!visible(n))setBranchCollapsed(n.line,false,false);
      return fitNodes(pair,true,.95);
    }
    function home(mark=true){
      if(!root)return fit(mark);
      const {w,h}=viewport();if(!w||!h)return false;
      if(w<760||(w>h*1.35&&h<340)){focusMode=true;syncFocusLabel();updateFocusGeometry();renderEdges();return fitNodes(familyNodes(),mark,1);}
      leaveFocus();syncFocusLabel();return fitNodes(familyNodes(),mark,1.05);
    }
    function zoom(factor) { leaveFocus();const {w,h}=viewport(); userMoved = true; setScaleAt(scale*factor,w/2,h/2); }
    function setBranchCollapsed(line, state, refit = true) {
      if (!['father','mother'].includes(line)) return false;
      state ? collapsed.add(line) : collapsed.delete(line);
      refreshVisibility();
      for (const c of document.querySelectorAll(`[data-tree-branch="${line}"],#toggle-${line}`)) {
        c.setAttribute('aria-expanded', String(!state)); c.dataset.collapsed = String(state);
      }
      refreshGeometry();if(refit){if(focusMode)home();else fit();}updateSheetBranchButtons();if(search?.value&&searchResults&&!searchResults.hidden)updateSearch();return true;
    }
    function toggleBranch(line) { return setBranchCollapsed(line,!collapsed.has(line)); }
    function revealAncestor(childId,parentId){
      const child=byId.get(String(childId)),parent=byId.get(String(parentId));
      if(!child||!parent||!visible(child)||!startsHidden(parent)||!ancestors(child).some(x=>x.node===parent))return false;
      if(revealed.has(idOf(parent)))return false;
      leaveFocus();revealed.add(idOf(parent));collapsed.delete(parent.line);refreshVisibility();refreshGeometry();
      for(const c of document.querySelectorAll(`[data-tree-branch="${parent.line}"],#toggle-${parent.line}`)){c.setAttribute('aria-expanded','true');c.dataset.collapsed='false';}
      if(search?.value&&searchResults&&!searchResults.hidden)updateSearch();
      return true;
    }
    function updateSheetBranchButtons() {
      if (!sheetBody) return;
      for (const b of sheetBody.querySelectorAll('[data-sheet-branch]')) {
        const line = b.dataset.sheetBranch, isCollapsed = collapsed.has(line);
        b.textContent = `${isCollapsed ? 'Показать' : 'Скрыть'}: ${branchLabel(line).toLocaleLowerCase('ru')}`;
        b.setAttribute('aria-expanded', String(!isCollapsed));
      }
    }
    function appendCandidateSources(n){
      if(n.entityType!=='HISTORICAL_CANDIDATE')return;
      const section=el('section','tree-historical-leads');
      section.append(el('h3','','Архивные источники'));
      const sources=[
        ['Анкета розыска 1954 года','https://pamyat-naroda.ru/heroes/memorial-chelovek_dopolnitelnoe_donesenie72428594/'],
        ['Наградной лист, февраль 1945','https://pamyat-naroda.ru/heroes/podvig-chelovek_nagrazhdenie24008116/'],
        ['Наградной лист, май 1945','https://pamyat-naroda.ru/heroes/podvig-chelovek_nagrazhdenie24421497/']
      ];
      for(const [label,url] of sources){const a=el('a','source-link',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';section.append(a);}
      sheetBody.append(section);
    }
    function appendHistoricalLeads(n){
      if(!Array.isArray(data.historicalLeads))return;
      const leads=data.historicalLeads.filter(l=>l&&String(l.relatedId)===idOf(n)&&l.status==='HYPOTHESIS');
      if(!leads.length)return;
      const section=el('section','tree-historical-leads');section.dataset.status='HYPOTHESIS';
      section.append(el('h3','','Возможная идентификация (не доказана)'),el('p','tree-sheet-concept','Сведения ниже относятся только к архивной записи, а не к установленной личности члена семьи. Совпадение ещё не подтверждено.'));
      for(const lead of leads){
        const item=el('article','tree-historical-lead'),years=displayYears(lead);
        item.append(el('strong','tree-lead-name',text(lead.name).trim()||'Архивная запись'));
        if(years)item.append(el('p','tree-lead-years',`Годы архивного кандидата: ${years}`));
        if(typeof lead.text==='string'&&lead.text.trim())item.append(el('p','',lead.text));
        const rows=detailRows(lead);if(rows.length){const list=el('ul','tree-sheet-details');for(const row of rows){const li=el('li','');if(row.label)li.append(el('strong','',`${row.label}: `));li.append(document.createTextNode(row.value));list.append(li);}item.append(list);}
        if(typeof lead.sourceUrl==='string'){
          try{const u=new URL(lead.sourceUrl);if(u.protocol==='https:'&&!u.username&&!u.password&&lead.sourceUrl==='https://pamyat-naroda.ru/heroes/memorial-chelovek_dopolnitelnoe_donesenie72428594/'){const a=el('a','source-link',text(lead.sourceLabel).trim()||'Открыть архивный источник');a.href=lead.sourceUrl;a.target='_blank';a.rel='noopener noreferrer';item.append(a);}}catch(_){}
        }
        section.append(item);
      }
      sheetBody.append(section);
    }
    function sheetIsOpen() { return !!sheet && !sheet.hidden && sheet.classList.contains('is-open'); }
    function openPerson(id, source = null) {
      const n=byId.get(String(id));if(!n||!visible(n)||!sheet||!sheetTitle||!sheetBody)return false;
      if (!sheetIsOpen()) previousFocus = source || document.activeElement;
      activeId = String(id); for (const [key, card] of cards) card.classList.toggle('is-selected', key === activeId);
      sheetTitle.textContent=displayName(n);sheetBody.replaceChildren();
      sheetBody.append(el('p','tree-sheet-meta',[displayRole(n),n.entityType==='HISTORICAL_CANDIDATE'?'Материнское направление поиска':branchLabel(n.line),displayYears(n)].filter(Boolean).join(' · ')));
      const status=el('p','tree-sheet-status',labelStatus(n.status));status.dataset.status=statusOf(n.status);sheetBody.append(status);
      if(statusOf(n.status)==='UNKNOWN_IDENTITY')sheetBody.append(el('p','tree-sheet-concept','Позиция биологического родителя предусмотрена. Имя и личность не установлены; не считается найденной персоной.'));
      const details=detailRows(n);
      if(details.length){const list=el('ul','tree-sheet-details');for(const row of details){const li=el('li','');if(row.label)li.append(el('strong','',`${row.label}: `));li.append(document.createTextNode(row.value));list.append(li);}sheetBody.append(list);}
      else if(statusOf(n.status)!=='UNKNOWN_IDENTITY')sheetBody.append(el('p','tree-sheet-empty','Дополнительных сведений пока нет.'));
      appendHistoricalLeads(n);appendCandidateSources(n);
      const identities=data.edges.filter(e=>e.kind==='POSSIBLE_IDENTITY'&&(String(e.from)===activeId||String(e.to)===activeId));
      if(identities.length){const section=el('section','tree-identity-section');section.dataset.status='HYPOTHESIS';
        section.append(el('h3','','Возможное тождество личности'),el('p','tree-sheet-concept','Не родственная связь. Совпадение личности не доказано.'));
        for(const e of identities){const other=byId.get(String(e.from)===activeId?String(e.to):String(e.from));if(!other)continue;
          const b=el('button','tree-branch-button tree-identity-link',displayName(other));b.type='button';b.dataset.identityTarget=idOf(other);section.append(b);}
        const view=el('button','tree-branch-button tree-identity-link','Показать обе карточки на древе');view.type='button';view.dataset.identityPair=activeId;section.append(view);
        sheetBody.append(section);
      }
      const relatives=el('ul','tree-sheet-details');for(const e of data.edges){
        const from=String(e.from),to=String(e.to);if(e.kind==='POSSIBLE_IDENTITY'||(from!==activeId&&to!==activeId))continue;
        const other=byId.get(from===activeId?to:from);if(!other||!visible(other))continue;
        const es=edgeStatus(e,n,other);const relation=es==='UNKNOWN_IDENTITY'?(from===activeId?'Позиция родителя':'Позиция потомка'):e.kind==='SIBLING_OF'?'Брат / сестра':e.kind==='SPOUSE_OF'?'Супруг / супруга':e.kind==='POSSIBLE_PARENT'?(from===activeId?'Возможный родитель':'Возможный ребёнок'):(from===activeId?'Родитель':'Ребёнок');
        const item=el('li','');
        const statusText=el('span','tree-status-text',es==='UNKNOWN_IDENTITY'?'место для сведений':labelStatus(es));statusText.dataset.status=es;
        item.append(document.createTextNode(`${relation}: ${displayName(other)} · `),statusText);relatives.append(item);
      }
      if(relatives.childNodes.length)sheetBody.append(el('h3','','Родственные связи'),relatives);
      const expandable=ancestors(n).filter(v=>startsHidden(v.node)&&!revealed.has(idOf(v.node)));
      if(expandable.length){const row=el('div','tree-sheet-branches tree-sheet-expand');row.append(el('h3','','Следующее поколение'));
        for(const {node:parent} of expandable){const b=el('button','tree-branch-button tree-expand-parent',`Показать: ${displayRole(parent)}`);b.type='button';b.dataset.revealAncestor=idOf(parent);b.setAttribute('aria-expanded','false');row.append(b);}sheetBody.append(row);}
      if (n.line === 'root') { const row = el('div','tree-sheet-branches'); for(const line of ['father','mother']) if(nodes.some(o=>o.line===line)){ const b=el('button','tree-branch-button'); b.type='button'; b.dataset.sheetBranch=line; row.append(b); } if(row.childNodes.length) sheetBody.append(row); updateSheetBranchButtons(); }
      sheet.hidden=false; sheet.removeAttribute('aria-hidden'); sheet.classList.add('is-open');
      if (sheet.tagName === 'DIALOG' && typeof sheet.showModal === 'function' && !sheet.open) { try { sheet.showModal(); } catch (_) {} }
      (sheetClose || sheetTitle).focus({preventScroll:true}); return true;
    }
    function closePerson() {
      if (!sheetIsOpen()) return false;
      sheet.classList.remove('is-open');
      if (sheet.tagName === 'DIALOG' && sheet.open) sheet.close();
      sheet.hidden=true; sheet.setAttribute('aria-hidden','true');
      for (const card of cards.values()) card.classList.remove('is-selected');
      activeId=null; if (previousFocus?.isConnected && !previousFocus.hidden) previousFocus.focus({preventScroll:true}); else stage.focus({preventScroll:true}); previousFocus=null; return true;
    }
    function updateSearch() {
      if (!searchResults || !search) return;
      const q=normalize(search.value); searchResults.replaceChildren();
      searchResults.hidden=!q; search.setAttribute('aria-expanded', String(!!q)); if(!q) return;
      const words=q.split(/\s+/),found=nodes.filter(n=>{if(!eligible(n))return false;const hay=normalize([displayName(n),displayRole(n),displayYears(n),...detailRows(n).flatMap(d=>[d.label,d.value])].join(' '));return words.every(w=>hay.includes(w));});
      const listType=/^(UL|OL)$/.test(searchResults.tagName);
      if(!found.length) { const empty=el(listType?'li':'p','tree-search-empty','Ничего не найдено'); searchResults.append(empty); return; }
      for(const n of found) { const b=el('button','tree-search-item'); b.type='button'; b.dataset.searchId=String(n.id);b.dataset.status=statusOf(n.status);
        b.append(el('strong','',displayName(n)),el('span','',[displayRole(n),displayYears(n)].filter(Boolean).join(' · ')),el('span','tree-status-text',labelStatus(n.status)));
        if(listType){const li=el('li','tree-search-row');li.append(b);searchResults.append(li);}else searchResults.append(b); }
    }
    function hideSearch() { if(searchResults){ searchResults.hidden=true; searchResults.replaceChildren(); } if(search) search.setAttribute('aria-expanded','false'); }
    function pickSearch(id, source) { if(center(id, Math.max(scale,.9))){ hideSearch(); openPerson(id, cards.get(String(id)) || source); } }
    function setGesture() {
      const arr = [...pointerMap.values()];
      if(arr.length>=2){ const a=arr[0],b=arr[1], mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2}; gesture={kind:'pinch', distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)), scale, wx:(mid.x-tx)/scale, wy:(mid.y-ty)/scale, moved:true};touchSequence=true; }
      else if(arr.length===1){const a=arr[0]; gesture={kind:'pan', x:a.x,y:a.y,tx,ty, moved:touchSequence}; }
      else gesture=null;
    }
    function pointerDown(e) {
      if(e.pointerType==='mouse' && e.button!==0) return;
      if(e.target.closest?.('button,input,textarea,select,a,[data-tree-control]') && !e.target.closest?.('.tree-person')) return;
      if(!pointerMap.size) touchSequence=false;
      const p=local(e); p.startX=p.x;p.startY=p.y;p.card=e.target.closest?.('.tree-person') || null;
      pointerMap.set(e.pointerId,p);if(pointerMap.size>=2)leaveFocus();setGesture();
      try {stage.setPointerCapture(e.pointerId);} catch(_) {}
      if(pointerMap.size>=2) e.preventDefault();
    }
    function pointerMove(e) {
      const p=pointerMap.get(e.pointerId); if(!p||!gesture) return;
      const point=local(e);p.x=point.x;p.y=point.y;
      if(gesture.kind==='pinch') { const [a,b]=[...pointerMap.values()]; if(!b)return; const d=Math.hypot(a.x-b.x,a.y-b.y); const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2}; scale=clamp(gesture.scale*d/gesture.distance); tx=mid.x-gesture.wx*scale;ty=mid.y-gesture.wy*scale; }
      else {const dx=p.x-gesture.x,dy=p.y-gesture.y;if(!gesture.moved&&Math.hypot(dx,dy)<DRAG)return;if(focusMode){leaveFocus();gesture.tx=tx;gesture.ty=ty;}gesture.moved=true;tx=gesture.tx+dx;ty=gesture.ty+dy;}
      userMoved=true;touchSequence=true;stage.classList.add('is-panning');apply(); if(e.cancelable)e.preventDefault();
    }
    function pointerEnd(e, cancelled = false) {
      const p=pointerMap.get(e.pointerId); if(!p)return;
      const point=local(e); const tap=!cancelled && pointerMap.size===1 && !touchSequence && !gesture?.moved && Math.hypot(point.x-p.startX,point.y-p.startY)<DRAG && p.card && !p.card.hidden;
      pointerMap.delete(e.pointerId); lastPointerEnd=Date.now();
      try {if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId);}catch(_){}
      if(pointerMap.size){touchSequence=true;setGesture();}else{gesture=null;touchSequence=false;stage.classList.remove('is-panning');}
      if(tap){const id=p.card.dataset.id;if(!focusMode&&scale<.8)center(id,.9);openPerson(id,p.card);}
      if(e.cancelable)e.preventDefault();
    }
    async function fullscreen() {
      if(!app)return;
      if(document.fullscreenElement){try{await document.exitFullscreen();}catch(_){}return;}
      if(fallbackFull){fallbackFull=false;app.classList.remove('tree-fullscreen-fallback');syncFullscreen();return;}
      if(app.requestFullscreen){try{await app.requestFullscreen();syncFullscreen();return;}catch(_){} }
      fallbackFull=true;app.classList.add('tree-fullscreen-fallback');syncFullscreen();
    }
    function syncFullscreen(){const button=$('fullscreen');if(button){const active=document.fullscreenElement===app||fallbackFull;button.setAttribute('aria-pressed',String(active));button.setAttribute('aria-label',active?'Выйти из полноэкранного режима':'Полноэкранный режим');button.dataset.fullscreenMode=document.fullscreenElement===app?'native':fallbackFull?'fallback':'off';}}
    function resized(){const next=viewport();if(!next.w||!next.h)return;refreshGeometry();if(!didInitialize){(options.start==='home'?home:fit)(false);}else if(size.w&&size.h){if(focusMode)home(false);else if(!userMoved) (options.start==='home'?home:fit)(false);else {tx+=(next.w-size.w)/2;ty+=(next.h-size.h)/2;apply();}}size=next;renderEdges();syncFocusLabel();}
    stage.classList.add('tree-stage');world.classList.add('tree-world');edgeLayer.classList.add('tree-edges');nodeLayer.classList.add('tree-nodes');
    edgeLayer.setAttribute('aria-hidden','true');if(!stage.hasAttribute('tabindex'))stage.tabIndex=0;if(!stage.hasAttribute('aria-label'))stage.setAttribute('aria-label','Интерактивное семейное древо');
    if(sheet){sheet.hidden=true;sheet.classList.remove('is-open');sheet.setAttribute('aria-hidden','true');if(!sheet.hasAttribute('role'))sheet.setAttribute('role','dialog');sheet.setAttribute('aria-labelledby','sheet-title');if(sheetClose)sheetClose.setAttribute('aria-label','Закрыть сведения');}
    if(searchResults){searchResults.hidden=true; searchResults.setAttribute('aria-live','polite');}
    if(search){search.setAttribute('aria-controls','search-results');search.setAttribute('aria-expanded','false');}
    render();
    on(stage,'pointerdown',pointerDown);on(stage,'pointermove',pointerMove,{passive:false});on(stage,'pointerup',e=>pointerEnd(e));on(stage,'pointercancel',e=>pointerEnd(e,true));on(stage,'lostpointercapture',e=>pointerEnd(e,true));
    on(nodeLayer,'click',e=>{const card=e.target.closest?.('.tree-person');if(card && (e.detail===0 || Date.now()-lastPointerEnd>450))openPerson(card.dataset.id,card);});
    on(stage,'wheel',e=>{e.preventDefault();leaveFocus();const p=local(e);const d=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1);userMoved=true;setScaleAt(scale*Math.exp(-d*.0017),p.x,p.y);},{passive:false});
    on(stage,'keydown',e=>{if(e.target!==stage)return;switch(e.key){case '+':case '=':zoom(1.25);break;case '-':zoom(.8);break;case 'Home':home();break;case 'End':fit();break;case 'ArrowLeft':leaveFocus();tx+=65;break;case 'ArrowRight':leaveFocus();tx-=65;break;case 'ArrowUp':leaveFocus();ty+=65;break;case 'ArrowDown':leaveFocus();ty-=65;break;default:return;}e.preventDefault();userMoved=true;apply();});
    on($('fit-view'),'click',()=>fit());on($('home-view'),'click',()=>home());on($('zoom-in'),'click',()=>zoom(1.25));on($('zoom-out'),'click',()=>zoom(.8));on($('fullscreen'),'click',fullscreen);on(document,'fullscreenchange',syncFullscreen);
    for(const line of ['father','mother']) for(const b of document.querySelectorAll(`[data-tree-branch="${line}"],#toggle-${line}`)){ b.setAttribute('aria-expanded','true');on(b,'click',()=>toggleBranch(line)); }
    on(sheetClose,'click',closePerson);on(sheet,'cancel',e=>{e.preventDefault();closePerson();});on(sheetBody,'click',e=>{const pair=e.target.closest?.('[data-identity-pair]');if(pair){const id=pair.dataset.identityPair;closePerson();centerIdentity(id);return;}const target=e.target.closest?.('[data-identity-target]');if(target){const id=target.dataset.identityTarget;closePerson();center(id,Math.max(scale,.9));openPerson(id,cards.get(id));return;}const b=e.target.closest?.('[data-sheet-branch]');if(b){toggleBranch(b.dataset.sheetBranch);return;}const expand=e.target.closest?.('[data-reveal-ancestor]');if(expand&&activeId){const id=expand.dataset.revealAncestor;if(revealAncestor(activeId,id)){closePerson();center(id,Math.max(scale,.9));cards.get(id)?.focus({preventScroll:true});}}});
    on(search,'input',updateSearch);on(search,'focus',()=>{if(search.value)updateSearch();});on(search,'keydown',e=>{if(e.key==='Escape'){hideSearch();e.preventDefault();}else if(e.key==='ArrowDown'){searchResults?.querySelector('button')?.focus();e.preventDefault();}else if(e.key==='Enter'){const b=searchResults?.querySelector('button[data-search-id]');if(b){e.preventDefault();pickSearch(b.dataset.searchId,b);}}});
    on(searchResults,'click',e=>{const b=e.target.closest?.('[data-search-id]');if(b)pickSearch(b.dataset.searchId,b);});
    on(searchResults,'keydown',e=>{if(!['ArrowDown','ArrowUp'].includes(e.key))return;const buttons=[...searchResults.querySelectorAll('button[data-search-id]')];const i=buttons.indexOf(document.activeElement);if(e.key==='ArrowUp'&&i<=0)search.focus();else buttons[Math.max(0,Math.min(buttons.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus();e.preventDefault();});
    on(document,'keydown',e=>{if(e.key==='Escape'&&sheetIsOpen()){e.preventDefault();closePerson();}else if(e.key==='Escape'&&fallbackFull){fallbackFull=false;app.classList.remove('tree-fullscreen-fallback');syncFullscreen();}else if(e.key==='Escape')hideSearch();});
    on(document,'pointerdown',e=>{if(searchResults&&!searchResults.hidden&&e.target!==search&&!searchResults.contains(e.target))hideSearch();});
    if(typeof ResizeObserver==='function'){resizeObserver=new ResizeObserver(resized);resizeObserver.observe(stage);}else on(global,'resize',resized);
    resized();frame=global.requestAnimationFrame(()=>{resized();syncFullscreen();});
    const controller={fit,home,center,zoom,openPerson,closePerson,fullscreen,setBranchCollapsed,toggleBranch,revealAncestor,getView:()=>({x:tx,y:ty,scale,collapsed:[...collapsed],revealedIds:[...revealed],visibleIds:nodes.filter(rendered).map(idOf),availableIds:nodes.filter(visible).map(idOf),viewMode:focusMode?'home':'full',activeId}),destroy(){abort.abort();resizeObserver?.disconnect();global.cancelAnimationFrame(frame);delete stage._treeController;}};
    stage._treeController=controller;return controller;
  }
  global.initTree=initTree;
})(window);
