'use strict';
(function () {
  const byId = id => document.getElementById(id);
  const minYear = 1900, maxYear = 2026;
  const mapHost = byId('atlasMap');
  if (!mapHost || typeof L === 'undefined') return;
  const atlas = L.map(mapHost, { preferCanvas: true, worldCopyJump: true }).setView([25, 20], 2);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 7, attribution: '&copy; OpenStreetMap contributors'
  }).addTo(atlas);
  const clusters = L.markerClusterGroup({ showCoverageOnHover: false, spiderfyOnMaxZoom: true });
  const heat = L.heatLayer([], { radius: 28, blur: 20, maxZoom: 6 });
  const markerLayer = L.layerGroup();
  const relationshipLayer = L.layerGroup().addTo(atlas);
  const arcLayer = L.layerGroup().addTo(atlas);
  const shapeLayer = L.geoJSON(COUNTRIES.features, {
    style: { color: '#5d7fa2', weight: 0.45, fillOpacity: 0.025 },
    onEachFeature: (feature, layer) => {
      layer.on('mouseover', e => drawRelationships(feature.properties.name, e.latlng));
      layer.on('mouseout', () => relationshipLayer.clearLayers());
      layer.on('click', () => {
        const country = feature.properties.name;
        const select = byId('country');
        if ([...select.options].some(o => o.value === country || o.text === country)) {
          select.value = country; select.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    }
  }).addTo(atlas);
  let heatOn = false, autoFocus = false, drawMode = '', dragStart = null, box = null, radius = null;
  let radiusMeters = 250000, lastFocusYear = null, selectedCompare = [], areaFilter = null, timelineRange = null;
  const aliases = {
    'Britain':'United Kingdom','Great Britain':'United Kingdom','UK':'United Kingdom',
    'United States':'United States of America','Russian Empire':'Russia','Soviet Union':'Russia',
    'Ottoman Empire':'Turkey','Qing China':'China','German Empire':'Germany',
    'Austria-Hungary':'Austria','DR Congo':'Dem. Rep. Congo','South Sudan':'S. Sudan',
    'Bosnia and Herzegovina':'Bosnia and Herz.','North Vietnam':'Vietnam','South Vietnam':'Vietnam',
    'Rhodesia':'Zimbabwe','Burma':'Myanmar','Hamas':'Palestine','Hezbollah':'Lebanon','Houthis':'Yemen',
    'Taliban':'Afghanistan','Biafra':'Nigeria','Malaya':'Malaysia'
  };
  const normalize = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const shapeNames = party => {
    const raw = String(party || '').replace(/\s*\(.*?\)/g, '').trim();
    const target = aliases[party] || aliases[raw] || raw;
    return Array.isArray(target) ? target : [target];
  };
  const countryCenters = {};
  COUNTRIES.features.forEach(f => {
    const pts = [];
    const walk = v => {
      if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') pts.push(v);
      else if (Array.isArray(v)) v.forEach(walk);
    };
    walk(f.geometry.coordinates);
    if (pts.length) countryCenters[f.properties.name] = [
      pts.reduce((s,p)=>s+p[1],0)/pts.length, pts.reduce((s,p)=>s+p[0],0)/pts.length
    ];
  });
  const activeInYear = c => c.start <= state.year && state.year <= (c.end == null ? maxYear : c.end);
  const current = () => CONFLICTS.filter(c => {
    const q = byId('search').value.trim().toLowerCase();
    const r = byId('region').value, t = byId('type').value, p = byId('country').value;
    const text = [c.name,c.type,c.region,c.why,c.outcome,...c.a,...c.b,...c.timeline.flat()].join(' ').toLowerCase();
    const yearMatch = timelineRange ? c.start <= timelineRange[1] && (c.end == null ? maxYear : c.end) >= timelineRange[0] : activeInYear(c);
    return yearMatch && (!q || text.includes(q)) && (!r || c.region === r) && (!t || c.type === t) &&
      (!p || c.shapesA.has(p) || c.shapesB.has(p) || c.host === p) && (!areaFilter || areaFilter(c));
  });
  const markerIcon = L.divIcon({ className:'atlas-marker-wrap', html:'<span class="atlas-marker"></span>', iconSize:[18,18], iconAnchor:[9,9] });
  function popup(c) {
    const escHtml = s => String(s ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
    return '<div class="atlas-popup"><b>'+escHtml(c.name)+'</b><small>'+c.start+'–'+(c.end == null ? 'ongoing' : c.end)+' · '+escHtml(c.type)+' · '+escHtml(c.region)+'</small>'+
      '<p>'+escHtml(c.a.join(', '))+' <b>→</b> '+escHtml(c.b.join(', '))+'</p>'+
      '<button data-atlas-action="open-playbook" data-id="'+c.id+'">Open playbook</button> '+
      '<button data-atlas-action="compare" data-id="'+c.id+'">+ Compare</button> '+
      '<button data-atlas-action="initiator" data-id="'+c.id+'">Filter by Initiator</button> '+
      '<button data-atlas-action="year" data-year="'+c.start+'">Jump to Year</button></div>';
  }
  function buildArcs(list) {
    arcLayer.clearLayers();
    list.forEach(c => {
      const initiator = c.a.map(shapeNames).flat().map(n=>countryCenters[n]).find(Boolean);
      if (!initiator) return;
      const end = [c.lat,c.lng];
      const mid = [(initiator[0]+end[0])/2 + Math.sign(end[0]-initiator[0] || 1)*Math.min(12,Math.abs(end[1]-initiator[1])*.12),
                   (initiator[1]+end[1])/2];
      const points = [];
      for (let i=0;i<=24;i++) {
        const t=i/24, u=1-t;
        points.push([u*u*initiator[0]+2*u*t*mid[0]+t*t*end[0],u*u*initiator[1]+2*u*t*mid[1]+t*t*end[1]]);
      }
      const air = /air|strike|bomb|missile|drone/i.test(c.type + ' ' + c.name);
      L.polyline(points,{color:air?'#ff7c7c':'#ffc34a',weight:air?2.8:2.1,opacity:.82,dashArray:air?'2 7':'8 7',className:air?'atlas-air-arc':'atlas-ground-arc'}).addTo(arcLayer);
    });
  }
  function refresh() {
    const list = current();
    const selected = state.selected == null ? null : CONFLICTS.find(c => c.id === state.selected);
    shapeLayer.setStyle(feature => {
      const name = feature.properties.name;
      if (selected?.shapesA?.has(name)) return { color: '#ff746e', weight: 1.8, fillColor: '#ff746e', fillOpacity: 0.28 };
      if (selected?.shapesB?.has(name)) return { color: '#54bfff', weight: 1.8, fillColor: '#54bfff', fillOpacity: 0.28 };
      if (selected?.host === name) return { color: '#ffd166', weight: 2.2, fillColor: '#ffd166', fillOpacity: 0.34 };
      return { color: '#5d7fa2', weight: 0.45, fillColor: '#274361', fillOpacity: 0.025 };
    });
    clusters.clearLayers(); markerLayer.clearLayers();
    const points = [];
    list.forEach(c => {
      const m = L.marker([c.lat,c.lng],{icon:markerIcon}).bindPopup(popup(c));
      m.on('click', () => {
        if (typeof select === 'function') select(c.id, false);
        if (autoFocus) atlas.panTo([c.lat,c.lng],{animate:true,duration:.7});
      });
      clusters.addLayer(m); markerLayer.addLayer(m);
      points.push([c.lat,c.lng,Math.max(0.25,Math.min(1, 0.35 + c.timeline.filter(x=>Number(String(x[0]).slice(0,4))===state.year).length*.18))]);
    });
    if (!atlas.hasLayer(clusters)) atlas.addLayer(clusters);
    if (heatOn) { heat.setLatLngs(points); if (!atlas.hasLayer(heat)) atlas.addLayer(heat); }
    else if (atlas.hasLayer(heat)) atlas.removeLayer(heat);
    buildArcs(list);
    if (autoFocus && list.length && lastFocusYear !== state.year) {
      const focused = list.find(c=>c.id===state.selected) || list[0];
      atlas.panTo([focused.lat,focused.lng],{animate:true,duration:.65});
      lastFocusYear = state.year;
    }
    syncHash();
  }
  function drawRelationships(country, latlng) {
    relationshipLayer.clearLayers();
    const linked = [];
    CONFLICTS.filter(c=>activeInYear(c) && (c.a.concat(c.b).some(p=>shapeNames(p).includes(country)))).forEach(c=>{
      const involvedA = c.a.some(p=>shapeNames(p).includes(country));
      const ownSide = (involvedA ? c.a : c.b).map(shapeNames).flat().filter(n=>n!==country);
      const opposing = (involvedA ? c.b : c.a).map(shapeNames).flat();
      ownSide.forEach(n=>{ if(countryCenters[n]) linked.push({name:n,coords:countryCenters[n],type:'ally / same side',conflict:c.name}); });
      opposing.forEach(n=>{ if(countryCenters[n]) linked.push({name:n,coords:countryCenters[n],type:involvedA?'target / opposing side':'initiator / opposing side',conflict:c.name}); });
    });
    const unique = [...new Map(linked.map(x=>[x.name,x])).values()].slice(0,30);
    unique.forEach(item=>{
      L.polyline([latlng,item.coords],{color:/ally|coalition/i.test(item.type)?'#56d7a0':'#ff9a76',weight:1.5,opacity:.8,dashArray:'4 5'}).bindTooltip(country+' ↔ '+item.name+'<br>'+item.type+'<br>'+item.conflict).addTo(relationshipLayer);
    });
    L.circleMarker(latlng,{radius:5,color:'#fff',fillColor:'#ffc34a',fillOpacity:1}).bindTooltip('<b>'+country+'</b><br>'+unique.length+' linked historical counterpart(s) in '+state.year,{sticky:true}).addTo(relationshipLayer);
  }
  function syncHash() {
    const params = new URLSearchParams();
    params.set('year',String(state.year));
    ['search','region','type','country'].forEach(id=>{ if(byId(id).value) params.set(id,byId(id).value); });
    if (state.selected != null) params.set('selected',String(state.selected));
    const center=atlas.getCenter();
    params.set('lat',center.lat.toFixed(3)); params.set('lng',center.lng.toFixed(3)); params.set('zoom',String(atlas.getZoom()));
    const hash='#'+params.toString();
    if (location.hash !== hash) history.replaceState(null,'',hash);
  }
  window.syncAtlasHash = syncHash;
  function setDrawMode(mode) {
    drawMode=mode; mapHost.classList.toggle('atlas-drawing',!!mode);
    byId('atlasBox').classList.toggle('active',mode==='box');
    byId('atlasRadius').classList.toggle('active',mode==='radius');
    atlas.dragging[mode==='box'||mode==='radius'?'disable':'enable']();
    if (box) { atlas.removeLayer(box); box=null; }
    if (radius) { atlas.removeLayer(radius); radius=null; }
  }
  atlas.on('mousedown',e=>{
    if (!drawMode) return;
    dragStart=e.latlng;
    if (drawMode==='radius') {
      radius=L.circle(dragStart,{radius:radiusMeters,color:'#ffc34a',fillOpacity:.08,weight:2}).addTo(atlas);
      setTimeout(()=>{ if(drawMode==='radius' && radius) applyAreaFilter(radius.getLatLng(),radius.getRadius()); },0);
    } else box=L.rectangle([dragStart,dragStart],{color:'#ffc34a',weight:2,fillOpacity:.08}).addTo(atlas);
  });
  atlas.on('mousemove',e=>{
    if (!dragStart || drawMode!=='box' || !box) return;
    box.setBounds(L.latLngBounds(dragStart,e.latlng));
  });
  atlas.on('mouseup',e=>{
    if (!dragStart) return;
    if (drawMode==='box' && box) {
      const bounds=box.getBounds();
      const hits=current().filter(c=>bounds.contains([c.lat,c.lng]));
      areaFilter = c => bounds.contains([c.lat,c.lng]);
      byId('atlasAreaStatus').textContent=hits.length+' conflict(s) inside selected box';
      refresh();
    }
    dragStart=null;
  });
  function applyAreaFilter(center,meters) {
    areaFilter = c => atlas.distance(center,L.latLng(c.lat,c.lng))<=meters;
    const hits=current();
    byId('atlasAreaStatus').textContent=hits.length+' conflict(s) within '+Math.round(meters/1000)+' km';
    refresh();
  }
  function filterToHits(hits) { if (hits.length===1 && typeof select==='function') select(hits[0].id,true); }
  mapHost.addEventListener('click',e=>{
    const b=e.target.closest('[data-atlas-action]');
    if(!b) return;
    const id=Number(b.dataset.id), c=CONFLICTS.find(x=>x.id===id);
    if(b.dataset.atlasAction==='open-playbook' && c && typeof select==='function') select(c.id,true);
    if(b.dataset.atlasAction==='compare' && c) {
      if(!selectedCompare.includes(id)) selectedCompare.push(id);
      byId('atlasCompareStatus').textContent='Compare list: '+selectedCompare.map(i=>CONFLICTS[i].name).join(' · ');
    }
    if(b.dataset.atlasAction==='initiator' && c) {
      const country=shapeNames(c.a[0])[0];
      const sel=byId('country'); const opt=[...sel.options].find(o=>o.value===country || o.text===country);
      if(opt) {sel.value=opt.value;sel.dispatchEvent(new Event('input',{bubbles:true}));}
    }
    if(b.dataset.atlasAction==='year') { state.year=Number(b.dataset.year); if(typeof setYear==='function') setYear(state.year); }
  });
  byId('atlasHeat').addEventListener('change',e=>{heatOn=e.target.checked;refresh();});
  byId('atlasAutoFocus').addEventListener('change',e=>{autoFocus=e.target.checked;lastFocusYear=null;refresh();});
  byId('atlasBox').addEventListener('click',()=>setDrawMode(drawMode==='box'?'':'box'));
  byId('atlasRadius').addEventListener('click',()=>setDrawMode(drawMode==='radius'?'':'radius'));
  byId('atlasRadiusSize').addEventListener('input',e=>{radiusMeters=Number(e.target.value)*1000;byId('atlasRadiusSize').nextElementSibling.textContent=e.target.value+' km';if(radius){radius.setRadius(radiusMeters);applyAreaFilter(radius.getLatLng(),radiusMeters);}});
  byId('atlasClearArea').addEventListener('click',()=>{setDrawMode('');areaFilter=null;timelineRange=null;byId('atlasAreaStatus').textContent='No area filter active';refresh();});
  ['year','search','region','type','country'].forEach(id=>byId(id).addEventListener(id==='year'?'input':'change',()=>{if(id==='year')timelineRange=null;lastFocusYear=null;refresh();}));
  let suppressBarClick = false;
  byId('histogram').addEventListener('click',e=>{if(suppressBarClick && e.target.tagName==='BUTTON'){e.preventDefault();e.stopPropagation();suppressBarClick=false;}},true);
  byId('histogram').addEventListener('pointerdown',e=>{
    if(e.target.tagName!=='BUTTON') return;
    const hist=byId('histogram'), startX=e.clientX, bars=[...hist.children], start=bars.indexOf(e.target);
    let end=start, selecting=true;
    const move=ev=>{const el=document.elementFromPoint(ev.clientX,ev.clientY);if(el&&el.parentElement===hist&&el.tagName==='BUTTON'){end=bars.indexOf(el);bars.forEach((b,i)=>b.classList.toggle('range-selected',i>=Math.min(start,end)&&i<=Math.max(start,end)));}};
    const up=()=>{if(!selecting)return;selecting=false;window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);const lo=minYear+Math.min(start,end),hi=minYear+Math.max(start,end);suppressBarClick=start!==end;timelineRange=[lo,hi];byId('year').value=lo;state.year=lo;byId('atlasAreaStatus').textContent='Timeline range selected: '+lo+'–'+hi+' · map shows conflicts overlapping this range';if(typeof setYear==='function')setYear(lo);refresh();};
    window.addEventListener('pointermove',move);window.addEventListener('pointerup',up,{once:true});
  });
  window.addEventListener('hashchange',()=>{
    const p=new URLSearchParams(location.hash.slice(1));
    if(p.has('year')) state.year=Math.max(minYear,Math.min(maxYear,Number(p.get('year'))||maxYear));
    ['search','region','type','country'].forEach(id=>{if(p.has(id))byId(id).value=p.get(id);});
    if(p.has('selected')) state.selected=Number(p.get('selected'));
    if(p.has('lat')&&p.has('lng')) atlas.setView([Number(p.get('lat')),Number(p.get('lng'))],Number(p.get('zoom'))||2,{animate:false});
    if(typeof render==='function') render(); refresh();
  });
  const p=new URLSearchParams(location.hash.slice(1));
  if(p.has('year')) state.year=Math.max(minYear,Math.min(maxYear,Number(p.get('year'))||maxYear));
  ['search','region','type','country'].forEach(id=>{if(p.has(id))byId(id).value=p.get(id);});
  if(p.has('selected')) state.selected=Number(p.get('selected'));
  if(p.has('lat')&&p.has('lng')) atlas.setView([Number(p.get('lat')),Number(p.get('lng'))],Number(p.get('zoom'))||2,{animate:false});
  if (location.hash.length > 1 && typeof render === 'function') render();
  atlas.on('moveend',syncHash);
  window.addEventListener('atlas:render',refresh);
  refresh();
})();