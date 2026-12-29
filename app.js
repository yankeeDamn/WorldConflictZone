'use strict';
const MIN = 1900, MAX = 2026;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Party names (historical or short) mapped to present-day map shapes.
const ALIASES = {
  'United States':'United States of America','Russian Empire':'Russia','Soviet Union':'Russia','Soviet Russia':'Russia',
  'Bolsheviks':'Russia','Ottoman Empire':'Turkey','Turkish Nationalists':'Turkey','Qing China':'China','German Empire':'Germany',
  'Austria-Hungary':['Austria','Hungary'],'DR Congo':'Dem. Rep. Congo','Zaire':'Dem. Rep. Congo','South Sudan':'S. Sudan',
  'Bosnia and Herzegovina':'Bosnia and Herz.','North Vietnam':'Vietnam','South Vietnam':'Vietnam','State of Vietnam':'Vietnam',
  'Việt Minh':'Vietnam','Viet Cong':'Vietnam','Rhodesia':'Zimbabwe','Malaya':'Malaysia','Burma':'Myanmar',
  'Federal Republic of Yugoslavia':['Serbia','Montenegro'],'Central African Republic':'Central African Rep.',
  'FLN':'Algeria','Biafra':'Nigeria','Hamas':'Palestine','Hezbollah':'Lebanon','Houthis':'Yemen','Taliban':'Afghanistan',
  'Kuomintang':'China','Nationalists (Kuomintang)':'China','Chinese Communist Party':'China','Bangladeshi forces':'Bangladesh',
  'Indonesian Republic':'Indonesia','Ukrainian People\'s Republic':'Ukraine','Soviet Ukraine':'Ukraine'
};
const MAP_NAMES = new Set(COUNTRIES.features.map(f => f.properties.name));

function shapesFor(party) {
  const base = party.replace(/\s*\(.*?\)/g, '').trim();
  const hit = ALIASES[party] || ALIASES[base];
  if (hit) return [].concat(hit);
  if (MAP_NAMES.has(base)) return [base];
  // e.g. "Iraqi armed groups" or "Nigeria and allies": only accept a leading country name.
  return [...MAP_NAMES, ...Object.keys(ALIASES)]
    .filter(n => base.startsWith(n + ' '))
    .flatMap(n => [].concat(ALIASES[n] || n));
}

// Country containing the conflict's map point (ray casting on present-day borders).
function countryAt(lng, lat) {
  const inRing = ring => ring.reduce((inside, [x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length];
    return (y1 > lat) !== (y2 > lat) && lng < (x2 - x1) * (lat - y1) / (y2 - y1) + x1 ? !inside : inside;
  }, false);
  return COUNTRIES.features.find(f => [].concat(f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)
    .some(poly => inRing(poly[0])))?.properties.name;
}

CONFLICTS.forEach((c, i) => {
  c.id = i;
  c.shapesA = new Set(c.a.flatMap(shapesFor));
  c.shapesB = new Set(c.b.flatMap(shapesFor));
  c.host = c.region === 'Global' ? undefined : countryAt(c.lng, c.lat);
  c.text = [c.name, c.type, c.region, c.why, c.outcome, ...c.a, ...c.b, ...c.timeline.flat()].join(' ').toLowerCase();
});
EVENTS.forEach(e => { e.text = Object.values(e).join(' ').toLowerCase(); });

const state = { year: MAX, selected: null, play: null };
let globe = null;

const endOf = c => c.end ?? MAX;
const active = (c, y) => c.start <= y && y <= endOf(c);
const span = c => c.end === null ? `${c.start}–ongoing` : c.start === c.end ? `${c.start}` : `${c.start}–${c.end}`;
const inYear = (c, y) => c.timeline.filter(([d]) => +d.slice(0, 4) === y);

function fmtDate(d) {
  const [y, m, day] = d.split('-').map(Number);
  if (!m) return String(y);
  return new Date(Date.UTC(y, m - 1, day || 1)).toLocaleDateString('en-GB',
    { timeZone: 'UTC', month: 'short', year: 'numeric', ...(day ? { day: 'numeric' } : {}) });
}

function matches(c) {
  const q = $('search').value.trim().toLowerCase(), r = $('region').value, t = $('type').value, p = $('country').value;
  return (!q || c.text.includes(q)) && (!r || c.region === r) && (!t || c.type === t) &&
         (!p || c.shapesA.has(p) || c.shapesB.has(p) || c.host === p);
}

function eventMatchesCountry(e, selectedCountry) {
  if (!selectedCountry) return true;
  const names = [selectedCountry, ...Object.keys(ALIASES).filter(k => [].concat(ALIASES[k]).includes(selectedCountry))];
  const parties = `${e['Attacking state(s)'] || ''};${e['Target state / territory'] || ''}`;
  return names.some(name => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\function yearEvents() {
  const q = $('search').value.trim().toLowerCase(), p = $('country').value;
  return EVENTS.filter(e => +e.Year === state.year && (!q || e.text.includes(q)) &&
    (!p || [p, ...Object.keys(ALIASES).filter(k => [].concat(ALIASES[k]).includes(p))]
      .some(n => (e['Attacking state(s)'] + ' ' + e['Target state / territory']).includes(n))));
}
');
    return new RegExp(`(^|[^A-Za-z])${escaped}(?=$|[^A-Za-z])`, 'i').test(parties);
  });
}

function sourceHost(raw) {
  try { return new URL(raw).hostname.replace(/^www\\./, ''); }
  catch { return ''; }
}

function yearEvents() {
  const q = $('search').value.trim().toLowerCase(), p = $('country').value;
  return EVENTS.filter(e => Number(e.Year) === state.year && (!q || e.text.includes(q)) && eventMatchesCountry(e, p));
}

function render() {
  const y = state.year;
  const list = CONFLICTS.filter(c => active(c, y) && matches(c))
    .sort((a, b) => inYear(b, y).length - inYear(a, y).length || b.start - a.start);
  if (!list.some(c => c.id === state.selected)) state.selected = list[0]?.id ?? null;

  $('year').value = y;
  $('yearLabel').textContent = y;
  document.querySelectorAll('.y').forEach(el => el.textContent = y);
  const started = list.filter(c => c.start === y).length, ended = list.filter(c => c.end === y).length;
  const ev = yearEvents();
  $('summary').textContent = `${list.length} active conflicts · ${started} began · ${ended} ended · ${ev.length} recorded operations`;

  $('conflictList').innerHTML = list.map(c => {
    const now = inYear(c, y);
    return `<button class="card${c.id === state.selected ? ' active' : ''}" data-id="${c.id}">
      <strong>${esc(c.name)}</strong><small>${span(c)} · ${esc(c.region)} · ${esc(c.type)}</small>
      <small>${esc(c.a.join(', '))} <b>vs</b> ${esc(c.b.join(', '))}</small>
      ${now.length ? `<span class="now">${esc(now.map(n => n[1]).join(' · '))}</span>` : ''}</button>`;
  }).join('') || '<p class="empty">No conflicts match. Try another year or reset the filters.</p>';

  $('eventList').innerHTML = ev.map(e => {
    const source = /^https:\/\//i.test(e['Source URL'] || '') ? e['Source URL'] : '';
    const host = sourceHost(source);
    return `<article class="card event-card">
      <strong>${esc(e['Event / operation'])}</strong>
      <small><b>Event date / period:</b> ${esc(e['Date / period'])} · <b>Indexed year:</b> ${esc(e.Year)} · ${esc(e['Type of action'])}</small>
      <small><b>Initiating force(s):</b> ${esc(e['Attacking state(s)'])}</small>
      <small><b>Target:</b> ${esc(e['Target state / territory'])}</small>
      <small>${esc(e['Context / caveat'])}</small>
      ${source ? `<p class="source-detail"><b>Source:</b> <a href="${esc(source)}" target="_blank" rel="noopener noreferrer">${esc(host || 'Open reference')} ↗</a></p>` : '<p class="source-detail">Source URL missing — needs review.</p>'}
    </article>`;
  }).join('') || '<p class="empty">No separate incident recorded for this year. This means no matching incident is currently indexed, not that no military action occurred.</p>';

  const counts = [...$('histogram').children];
  const data = counts.map((_, i) => CONFLICTS.filter(c => active(c, MIN + i) && matches(c)).length);
  const top = Math.max(1, ...data);
  counts.forEach((bar, i) => {
    bar.style.height = Math.max(4, data[i] / top * 100) + '%';
    bar.title = `${MIN + i}: ${data[i]} conflicts`;
    bar.classList.toggle('on', MIN + i === y);
  });

  renderDetails();
  renderGlobe(list);
  history.replaceState(null, '', '#year=' + y);
}

function renderDetails() {
  const c = CONFLICTS[state.selected];
  if (!c) { $('details').innerHTML = '<p class="empty">Select a conflict to see who was involved, why, and its timeline.</p>'; return; }
  const y = state.year, now = inYear(c, y);
  const earlier = c.timeline.filter(([d]) => +d.slice(0, 4) < y).pop();
  const thisYear = now.length
    ? `<ul class="timeline">${now.map(([d, t]) => `<li class="on"><span>${fmtDate(d)}</span><span>${esc(t)}</span></li>`).join('')}</ul>`
    : `<p class="empty">Conflict continuing. No dated milestone is recorded for ${y}.${earlier ? ` Previous milestone: ${fmtDate(earlier[0])}, ${esc(earlier[1])}.` : ''}</p>`;
  $('details').innerHTML = `
    <p class="meta">${span(c)} · ${esc(c.region)} · ${esc(c.type)}</p>
    <h3>${esc(c.name)}</h3>
    <h4>What happened in ${y}</h4>${thisYear}
    <h4>Who was involved</h4>
    <div class="side"><b>Side A:</b> ${esc(c.a.join(', '))}</div>
    <div class="side b"><b>Side B:</b> ${esc(c.b.join(', '))}</div>
    <h4>Why it happened</h4><p>${esc(c.why)}</p>
    <h4>Outcome</h4><p>${esc(c.outcome)}</p>
    <h4>Full timeline</h4>
    <ul class="timeline">${c.timeline.map(([d, t]) => {
      const yr = +d.slice(0, 4);
      const label = yr >= MIN ? `<button data-year="${yr}">${fmtDate(d)}</button>` : `<span>${fmtDate(d)}</span>`;
      return `<li class="${yr === y ? 'on' : ''}">${label}<span>${esc(t)}</span></li>`;
    }).join('')}</ul>
    <h4>Further reading</h4>
    <p><a href="https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(c.name)}" target="_blank" rel="noopener noreferrer">Search Wikipedia for this conflict ↗</a></p>`;
}

function renderGlobe(list) {
  if (!globe) return;
  const c = CONFLICTS[state.selected];
  globe.polygonCapColor(f => {
      const n = f.properties.name;
      if (c?.shapesA.has(n)) return 'rgba(255,107,94,.85)';
      if (c?.shapesB.has(n)) return 'rgba(67,183,255,.85)';
      if (c?.host === n) return 'rgba(255,195,74,.7)';
      return 'rgba(40,70,105,.75)';
    })
    .pointsData(list.map(x => ({ lat: x.lat, lng: x.lng, id: x.id, label: x.name, on: x.id === state.selected })));
}

function select(id, move) {
  state.selected = id;
  render();
  const c = CONFLICTS[id];
  if (globe && move && c) globe.pointOfView({ lat: c.lat, lng: c.lng, altitude: 1.8 }, 800);
}

function setYear(y) {
  state.year = Math.min(MAX, Math.max(MIN, y));
  render();
}

function stop() {
  clearInterval(state.play);
  state.play = null;
  $('play').textContent = 'Play';
}

function initGlobe() {
  const el = $('globe');
  try {
    globe = Globe()(el)
      .backgroundColor('#030a13').showAtmosphere(true).atmosphereColor('#3a9dff')
      .width(el.clientWidth).height(el.clientHeight)
      .polygonsData(COUNTRIES.features)
      .polygonSideColor(() => 'rgba(20,40,65,.6)').polygonStrokeColor(() => '#8fb3da')
      .polygonAltitude(0.008)
      .polygonLabel(f => esc(f.properties.name))
      .pointLat('lat').pointLng('lng').pointAltitude(d => d.on ? 0.12 : 0.03)
      .pointRadius(d => d.on ? 0.7 : 0.4).pointColor(d => d.on ? '#ffffff' : '#ffc34a')
      .pointLabel(d => esc(d.label))
      .onPointClick(d => select(d.id, true));
    globe.globeMaterial().color.set('#0d2a47');
    globe.pointOfView({ lat: 25, lng: 30, altitude: 2.3 });
    new ResizeObserver(() => globe.width(el.clientWidth).height(el.clientHeight)).observe(el);
  } catch (err) {
    globe = null;
    el.innerHTML = '<p class="empty" style="padding:16px">The 3D globe could not load (it needs WebGL and a connection to cdn.jsdelivr.net). Everything else still works.</p>';
  }
}

function fill(id, values) {
  $(id).insertAdjacentHTML('beforeend', values.map(v => `<option>${esc(v)}</option>`).join(''));
}

fill('region', [...new Set(CONFLICTS.map(c => c.region))].sort());
fill('type', [...new Set(CONFLICTS.map(c => c.type))].sort());
fill('country', [...new Set(CONFLICTS.flatMap(c => [...c.shapesA, ...c.shapesB, c.host].filter(Boolean)))].sort());
for (let y = MIN; y <= MAX; y++) {
  const bar = document.createElement('button');
  bar.tabIndex = -1;
  bar.setAttribute('aria-label', String(y));
  bar.onclick = () => { stop(); setYear(y); };
  $('histogram').append(bar);
}
['search', 'region', 'type', 'country'].forEach(id => $(id).addEventListener('input', render));
$('reset').onclick = () => { ['search', 'region', 'type', 'country'].forEach(id => $(id).value = ''); render(); };
$('year').addEventListener('input', e => { stop(); setYear(+e.target.value); });
$('prev').onclick = () => { stop(); setYear(state.year - 1); };
$('next').onclick = () => { stop(); setYear(state.year + 1); };
$('play').onclick = () => {
  if (state.play) return stop();
  if (state.year === MAX) setYear(MIN);
  $('play').textContent = 'Pause';
  state.play = setInterval(() => state.year >= MAX ? stop() : setYear(state.year + 1), 1500);
};
$('conflictList').addEventListener('click', e => {
  const card = e.target.closest('[data-id]');
  if (card) select(+card.dataset.id, true);
});
$('details').addEventListener('click', e => {
  const b = e.target.closest('[data-year]');
  if (b) { stop(); setYear(+b.dataset.year); }
});

const fromHash = +(location.hash.match(/year=(\d{4})/) || [])[1];
if (fromHash) state.year = Math.min(MAX, Math.max(MIN, fromHash));
initGlobe();
render();
