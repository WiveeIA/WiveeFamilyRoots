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
    const labelStatus = value => value === 'HYPOTHESIS' ? 'Гипотеза' : 'Со слов семьи';
    const branchLabel = value => value === 'father' ? 'Отцовская линия' : value === 'mother' ? 'Материнская линия' : 'Семья';
    const normalize = value => text(value).toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
    const byId = new Map(), cards = new Map();
    const collapsed = new Set();
    const nodes = data.nodes.filter(n => n && n.id != null && Number.isFinite(n.x) && Number.isFinite(n.y));
    for (const n of nodes) byId.set(String(n.id), n);
    const root = nodes.find(n => n.line === 'root') || nodes[0];
    const MIN = 0.055, MAX = 2.6, DRAG = 7;
    let tx = 0, ty = 0, scale = 1, activeId = null, previousFocus = null, fallbackFull = false;
    let userMoved = false, didInitialize = false, size = {w: 0, h: 0};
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
    function visible(n) { return !collapsed.has(n.line); }
    function cardSize(n) { const c = cards.get(String(n.id)); return {w:c?.offsetWidth || 188, h:c?.offsetHeight || 96}; }
    function render() {
      edgeLayer.replaceChildren(); nodeLayer.replaceChildren(); cards.clear();
      for (const n of nodes) {
        const id = String(n.id), c = el('button', `tree-person tree-line-${n.line === 'father' || n.line === 'mother' ? n.line : 'root'}`);
        c.type = 'button'; c.dataset.id = id; c.dataset.status = n.status === 'HYPOTHESIS' ? 'HYPOTHESIS' : 'FAMILY_REPORTED';
        c.style.left = `${n.x}px`; c.style.top = `${n.y}px`; c.hidden = !visible(n);
        c.setAttribute('aria-label', [n.label, n.role, branchLabel(n.line), labelStatus(n.status)].filter(Boolean).join(', '));
        c.setAttribute('aria-haspopup', 'dialog');
        c.append(el('span', 'tree-person-role', n.role || branchLabel(n.line)), el('span', 'tree-person-name', n.label || 'Неизвестно'), el('span', 'tree-person-status', labelStatus(n.status)));
        nodeLayer.append(c); cards.set(id, c);
      }
      renderEdges();
    }
    function renderEdges() {
      edgeLayer.replaceChildren();
      for (const edge of data.edges) {
        const a = byId.get(String(edge.from)), b = byId.get(String(edge.to));
        if (!a || !b || !visible(a) || !visible(b) || a === b) continue;
        const ac = cardSize(a), bc = cardSize(b), dx = b.x - a.x, dy = b.y - a.y;
        let x1, y1, x2, y2, d;
        // Attach to the nearest appropriate card side, using right angles for a legible tree.
        if (edge.kind !== "SIBLING_OF" && Math.abs(dy) > 0) {
          const sign = dy >= 0 ? 1 : -1;
          x1 = a.x; y1 = a.y + sign * ac.h / 2; x2 = b.x; y2 = b.y - sign * bc.h / 2;
          const mid = (y1 + y2) / 2;
          d = `M ${x1} ${y1} V ${mid} H ${x2} V ${y2}`;
        } else {
          const sign = dx >= 0 ? 1 : -1;
          x1 = a.x + sign * ac.w / 2; y1 = a.y; x2 = b.x - sign * bc.w / 2; y2 = b.y;
          const mid = (x1 + x2) / 2;
          d = `M ${x1} ${y1} H ${mid} V ${y2} H ${x2}`;
        }
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', d); p.setAttribute('class', `tree-edge ${edge.status === 'HYPOTHESIS' ? 'tree-edge-hypothesis' : edge.kind==='SIBLING_OF'?'tree-edge-sibling':'tree-edge-reported'}`);
        const line = a.line === 'root' ? b.line : a.line;
        if (line === 'father' || line === 'mother') p.dataset.line = line;
        p.setAttribute('aria-hidden', 'true'); edgeLayer.append(p);
      }
    }
    function setScaleAt(next, x, y) {
      next = clamp(next); const ratio = next / scale;
      tx = x - (x - tx) * ratio; ty = y - (y - ty) * ratio; scale = next; apply();
    }
    function fit(mark = true) {
      const {w,h} = viewport(); const onscreen = nodes.filter(visible); if (!w || !h || !onscreen.length) return false;
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const n of onscreen) { const s = cardSize(n); left=Math.min(left,n.x-s.w/2);right=Math.max(right,n.x+s.w/2);top=Math.min(top,n.y-s.h/2);bottom=Math.max(bottom,n.y+s.h/2); }
      const margin = Math.min(34, w * .07, h * .07);
      scale = clamp(Math.min((w-2*margin)/Math.max(1,right-left),(h-2*margin)/Math.max(1,bottom-top),1.25));
      tx = w/2 - (left+right)/2*scale; ty = h/2 - (top+bottom)/2*scale;
      if (mark) userMoved = true; didInitialize = true; apply(); return true;
    }
    function center(id, nextScale = null, mark = true) {
      const n = byId.get(String(id)); if (!n) return false;
      if (!visible(n)) setBranchCollapsed(n.line, false, false);
      const {w,h} = viewport(); if (!w || !h) return false;
      if (nextScale != null) scale = clamp(nextScale);
      tx = w/2 - n.x * scale; ty = h/2 - n.y * scale;
      if (mark) userMoved = true; didInitialize = true; apply(); return true;
    }
    function home(mark = true) { return root ? center(root.id, Math.min(1.05, Math.max(.72, (viewport().w-16)/428)), mark) : fit(mark); }
    function zoom(factor) { const {w,h} = viewport(); userMoved = true; setScaleAt(scale*factor,w/2,h/2); }
    function setBranchCollapsed(line, state, refit = true) {
      if (!['father','mother'].includes(line)) return false;
      state ? collapsed.add(line) : collapsed.delete(line);
      for (const n of nodes) { if (n.line === line) cards.get(String(n.id)).hidden = state; }
      for (const c of document.querySelectorAll(`[data-tree-branch="${line}"],#toggle-${line}`)) {
        c.setAttribute('aria-expanded', String(!state)); c.dataset.collapsed = String(state);
      }
      renderEdges(); if (refit) fit(); updateSheetBranchButtons(); return true;
    }
    function toggleBranch(line) { return setBranchCollapsed(line,!collapsed.has(line)); }
    function updateSheetBranchButtons() {
      if (!sheetBody) return;
      for (const b of sheetBody.querySelectorAll('[data-sheet-branch]')) {
        const line = b.dataset.sheetBranch, isCollapsed = collapsed.has(line);
        b.textContent = `${isCollapsed ? 'Показать' : 'Скрыть'}: ${branchLabel(line).toLocaleLowerCase('ru')}`;
        b.setAttribute('aria-expanded', String(!isCollapsed));
      }
    }
    function sheetIsOpen() { return !!sheet && !sheet.hidden && sheet.classList.contains('is-open'); }
    function openPerson(id, source = null) {
      const n = byId.get(String(id)); if (!n || !sheet || !sheetTitle || !sheetBody) return false;
      if (!sheetIsOpen()) previousFocus = source || document.activeElement;
      activeId = String(id); for (const [key, card] of cards) card.classList.toggle('is-selected', key === activeId);
      sheetTitle.textContent = text(n.label || 'Неизвестно');
      sheetBody.replaceChildren();
      sheetBody.append(el('p', 'tree-sheet-meta', [n.role, branchLabel(n.line)].filter(Boolean).join(' · ')));
      const status = el('p','tree-sheet-status', labelStatus(n.status)); status.dataset.status = n.status === 'HYPOTHESIS' ? 'HYPOTHESIS' : 'FAMILY_REPORTED'; sheetBody.append(status);
      const details=Array.isArray(n.details)?n.details.filter(v=>typeof v==='string' && v.trim()):[];
      if (details.length) { const list=el('ul','tree-sheet-details'); for(const d of details) list.append(el('li','',d)); sheetBody.append(list); }
      else sheetBody.append(el('p','tree-sheet-empty','Дополнительных сведений пока нет.'));
      const relatives=el('ul','tree-sheet-details');for(const e of data.edges){const from=String(e.from),to=String(e.to);if(from!==activeId&&to!==activeId)continue;const other=byId.get(from===activeId?to:from);if(!other)continue;const relation=e.kind==='SIBLING_OF'?'Брат / сестра':e.kind==='POSSIBLE_PARENT'?(from===activeId?'Возможный родитель':'Возможный ребёнок'):(from===activeId?'Родитель':'Ребёнок');relatives.append(el('li','',relation+': '+other.label+' · '+labelStatus(e.status)));}if(relatives.childNodes.length){sheetBody.append(el('h3','','Родственные связи'),relatives);}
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
      const words=q.split(/\s+/), found=nodes.filter(n=> { const hay=normalize([n.label,n.role,...(Array.isArray(n.details)?n.details:[])].join(' ')); return words.every(w=>hay.includes(w)); });
      const listType=/^(UL|OL)$/.test(searchResults.tagName);
      if(!found.length) { const empty=el(listType?'li':'p','tree-search-empty','Ничего не найдено'); searchResults.append(empty); return; }
      for(const n of found) { const b=el('button','tree-search-item'); b.type='button'; b.dataset.searchId=String(n.id); b.append(el('strong','',n.label),el('span','',n.role || branchLabel(n.line))); if(listType){const li=el('li','tree-search-row');li.append(b);searchResults.append(li);}else searchResults.append(b); }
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
      pointerMap.set(e.pointerId,p); setGesture();
      try {stage.setPointerCapture(e.pointerId);} catch(_) {}
      if(pointerMap.size>=2) e.preventDefault();
    }
    function pointerMove(e) {
      const p=pointerMap.get(e.pointerId); if(!p||!gesture) return;
      const point=local(e);p.x=point.x;p.y=point.y;
      if(gesture.kind==='pinch') { const [a,b]=[...pointerMap.values()]; if(!b)return; const d=Math.hypot(a.x-b.x,a.y-b.y); const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2}; scale=clamp(gesture.scale*d/gesture.distance); tx=mid.x-gesture.wx*scale;ty=mid.y-gesture.wy*scale; }
      else {const dx=p.x-gesture.x,dy=p.y-gesture.y;if(!gesture.moved && Math.hypot(dx,dy)<DRAG)return;gesture.moved=true;tx=gesture.tx+dx;ty=gesture.ty+dy;}
      userMoved=true;touchSequence=true;stage.classList.add('is-panning');apply(); if(e.cancelable)e.preventDefault();
    }
    function pointerEnd(e, cancelled = false) {
      const p=pointerMap.get(e.pointerId); if(!p)return;
      const point=local(e); const tap=!cancelled && pointerMap.size===1 && !touchSequence && !gesture?.moved && Math.hypot(point.x-p.startX,point.y-p.startY)<DRAG && p.card && !p.card.hidden;
      pointerMap.delete(e.pointerId); lastPointerEnd=Date.now();
      try {if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId);}catch(_){}
      if(pointerMap.size){touchSequence=true;setGesture();}else{gesture=null;touchSequence=false;stage.classList.remove('is-panning');}
      if(tap){const id=p.card.dataset.id;if(scale<.8)center(id,.9);openPerson(id,p.card);}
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
    function resized(){const next=viewport();if(!next.w||!next.h)return;if(!didInitialize){(options.start==='home'?home:fit)(false);}else if(size.w&&size.h){if(!userMoved) (options.start==='home'?home:fit)(false);else {tx+=(next.w-size.w)/2;ty+=(next.h-size.h)/2;apply();}}size=next;renderEdges();}
    stage.classList.add('tree-stage');world.classList.add('tree-world');edgeLayer.classList.add('tree-edges');nodeLayer.classList.add('tree-nodes');
    edgeLayer.setAttribute('aria-hidden','true');if(!stage.hasAttribute('tabindex'))stage.tabIndex=0;if(!stage.hasAttribute('aria-label'))stage.setAttribute('aria-label','Интерактивное семейное древо');
    if(sheet){sheet.hidden=true;sheet.classList.remove('is-open');sheet.setAttribute('aria-hidden','true');if(!sheet.hasAttribute('role'))sheet.setAttribute('role','dialog');sheet.setAttribute('aria-labelledby','sheet-title');if(sheetClose)sheetClose.setAttribute('aria-label','Закрыть сведения');}
    if(searchResults){searchResults.hidden=true; searchResults.setAttribute('aria-live','polite');}
    if(search){search.setAttribute('aria-controls','search-results');search.setAttribute('aria-expanded','false');}
    render();
    on(stage,'pointerdown',pointerDown);on(stage,'pointermove',pointerMove,{passive:false});on(stage,'pointerup',e=>pointerEnd(e));on(stage,'pointercancel',e=>pointerEnd(e,true));on(stage,'lostpointercapture',e=>pointerEnd(e,true));
    on(nodeLayer,'click',e=>{const card=e.target.closest?.('.tree-person');if(card && (e.detail===0 || Date.now()-lastPointerEnd>450))openPerson(card.dataset.id,card);});
    on(stage,'wheel',e=>{e.preventDefault();const p=local(e);const d=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1);userMoved=true;setScaleAt(scale*Math.exp(-d*.0017),p.x,p.y);},{passive:false});
    on(stage,'keydown',e=>{if(e.target!==stage)return;switch(e.key){case '+':case '=':zoom(1.25);break;case '-':zoom(.8);break;case 'Home':home();break;case 'End':fit();break;case 'ArrowLeft':tx+=65;break;case 'ArrowRight':tx-=65;break;case 'ArrowUp':ty+=65;break;case 'ArrowDown':ty-=65;break;default:return;}e.preventDefault();userMoved=true;apply();});
    on($('fit-view'),'click',()=>fit());on($('home-view'),'click',()=>home());on($('zoom-in'),'click',()=>zoom(1.25));on($('zoom-out'),'click',()=>zoom(.8));on($('fullscreen'),'click',fullscreen);on(document,'fullscreenchange',syncFullscreen);
    for(const line of ['father','mother']) for(const b of document.querySelectorAll(`[data-tree-branch="${line}"],#toggle-${line}`)){ b.setAttribute('aria-expanded','true');on(b,'click',()=>toggleBranch(line)); }
    on(sheetClose,'click',closePerson);on(sheet,'cancel',e=>{e.preventDefault();closePerson();});on(sheetBody,'click',e=>{const b=e.target.closest?.('[data-sheet-branch]');if(b)toggleBranch(b.dataset.sheetBranch);});
    on(search,'input',updateSearch);on(search,'focus',()=>{if(search.value)updateSearch();});on(search,'keydown',e=>{if(e.key==='Escape'){hideSearch();e.preventDefault();}else if(e.key==='ArrowDown'){searchResults?.querySelector('button')?.focus();e.preventDefault();}else if(e.key==='Enter'){const b=searchResults?.querySelector('button[data-search-id]');if(b){e.preventDefault();pickSearch(b.dataset.searchId,b);}}});
    on(searchResults,'click',e=>{const b=e.target.closest?.('[data-search-id]');if(b)pickSearch(b.dataset.searchId,b);});
    on(searchResults,'keydown',e=>{if(!['ArrowDown','ArrowUp'].includes(e.key))return;const buttons=[...searchResults.querySelectorAll('button[data-search-id]')];const i=buttons.indexOf(document.activeElement);if(e.key==='ArrowUp'&&i<=0)search.focus();else buttons[Math.max(0,Math.min(buttons.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus();e.preventDefault();});
    on(document,'keydown',e=>{if(e.key==='Escape'&&sheetIsOpen()){e.preventDefault();closePerson();}else if(e.key==='Escape'&&fallbackFull){fallbackFull=false;app.classList.remove('tree-fullscreen-fallback');syncFullscreen();}else if(e.key==='Escape')hideSearch();});
    on(document,'pointerdown',e=>{if(searchResults&&!searchResults.hidden&&e.target!==search&&!searchResults.contains(e.target))hideSearch();});
    if(typeof ResizeObserver==='function'){resizeObserver=new ResizeObserver(resized);resizeObserver.observe(stage);}else on(global,'resize',resized);
    resized();frame=global.requestAnimationFrame(()=>{resized();syncFullscreen();});
    const controller={fit,home,center,zoom,openPerson,closePerson,fullscreen,setBranchCollapsed,toggleBranch,getView:()=>({x:tx,y:ty,scale,collapsed:[...collapsed],activeId}),destroy(){abort.abort();resizeObserver?.disconnect();global.cancelAnimationFrame(frame);delete stage._treeController;}};
    stage._treeController=controller;return controller;
  }
  global.initTree=initTree;
})(window);
