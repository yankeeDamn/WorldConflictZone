'use strict';
const MIN = 1900, MAX = 2026;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// Party names (historical or short) mapped to present-day map shapes.
const ALIASES = {
  'Britain':'United Kingdom','Great Britain':'United Kingdom','UK':'United Kingdom',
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
let globeLinksOn = true;
let globeLabelsOn = true;
let globeAttacksOn = true;
let globeHeatOn = false;
const countryAnchors = new Map();
COUNTRIES.features.forEach(feature => {
  const polygons = feature.geometry.type === 'Polygon'
    ? [feature.geometry.coordinates]
    : feature.geometry.coordinates;
  // Use the exterior ring of the polygon with the most vertices as a schematic anchor.
  let largest = null;
  polygons.forEach(poly => {
    const ring = poly[0];
    if (ring && (!largest || ring.length > largest.length)) largest = ring;
  });
  if (largest?.length) {
    const points = largest.slice(0, -1);
    countryAnchors.set(feature.properties.name, {
      lat: points.reduce((sum, p) => sum + p[1], 0) / points.length,
      lng: points.reduce((sum, p) => sum + p[0], 0) / points.length
    });
  }
});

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

function normalizePartyText(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function eventMatchesCountry(e, selectedCountry) {
  if (!selectedCountry) return true;
  const names = [selectedCountry, ...Object.keys(ALIASES).filter(k => [].concat(ALIASES[k]).includes(selectedCountry))];
  const parties = ' ' + normalizePartyText(`${e['Attacking state(s)'] || ''};${e['Target state / territory'] || ''}`) + ' ';
  return names.some(name => {
    const normalized = normalizePartyText(name);
    return normalized && parties.includes(' ' + normalized + ' ');
  });
}

function sourceHost(raw) {
  try {
    const host = new URL(raw).hostname;
    return host.startsWith('www.') ? host.slice(4) : host;
  } catch { return ''; }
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
  const scenario = $('yearScenarioSummary');
  if (scenario) {
    const names = list.slice(0, 4).map(c => esc(c.name));
    const ops = ev.slice(0, 3).map(e => esc(e['Event / operation']));
    const conflictText = list.length ? 'The atlas records ' + names.join(', ') + (list.length > 4 ? ' and ' + (list.length - 4) + ' more conflict records' : '') + ' as active in this year.' : 'No conflict records match this year and filter selection.';
    const operationText = ev.length ? ' Indexed operations include ' + ops.join(', ') + (ev.length > 3 ? ' and ' + (ev.length - 3) + ' more records' : '') + '.' : ' No separate operation is indexed for this year under the current filters.';
    scenario.innerHTML = '<div class="scenario-metrics"><span><strong>' + list.length + '</strong> active conflict records</span><span><strong>' + ev.length + '</strong> indexed operations</span><span><strong>' + started + ' / ' + ended + '</strong> started / ended</span></div><p><strong>' + y + ' in context:</strong> ' + conflictText + operationText + '</p><p class="scenario-hint">Choose a conflict below for its full historical playbook. The timeline marks recorded milestones for this year and preserves the conflict’s broader chronology.</p>';
  }
  const playbackBadge = $('playbackYearBadge');
  if (playbackBadge) playbackBadge.textContent = 'Year in focus · ' + y;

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

  renderYearGraph();

  renderDetails();
  renderGlobe(list);
  window.dispatchEvent(new Event('atlas:render'));
  if (window.syncAtlasHash) window.syncAtlasHash(); else history.replaceState(null, '', '#year=' + y);
}

function renderHistoricalGallery(conflict, year) {
  const images = HISTORICAL_IMAGES.filter(item => item.conflict === conflict.name);
  if (!images.length) {
    return `<section class="playbook-section historical-gallery-section">
      <h4>Historical photographs</h4>
      <p class="historical-gallery-empty">No verified archival photographs have been curated for this conflict yet. Image coverage will expand as sources are reviewed.</p>
    </section>`;
  }
  const exact = images.filter(item => item.year === year);
  const chosen = (exact.length ? exact : [...images].sort((a, b) => Math.abs(a.year - year) - Math.abs(b.year - year))).slice(0, 3);
  const yearNote = exact.length
    ? `Photographs dated to ${year}.`
    : `Closest sourced archive image(s) for this conflict; they are dated separately and are not necessarily photographs of events in ${year}.`;
  return `<section class="playbook-section historical-gallery-section">
    <h4>Historical photographs</h4>
    <p class="historical-gallery-intro">${yearNote} Open each source record for full cataloguing and rights information.</p>
    <div class="historical-image-grid">${chosen.map(item => `<article class="historical-image-card">
      <a class="historical-image-open" href="${esc(item.sourceUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Open source record for ${esc(item.caption)}">
        <img src="${esc(item.imageUrl)}" alt="${esc(item.caption)}" loading="lazy" decoding="async">
        <span class="historical-image-fallback" hidden>Image preview unavailable. Open the archive record to view the source.</span>
      </a>
      <div class="historical-image-copy">
        <span class="historical-image-date">${esc(item.dateLabel)}</span>
        <p>${esc(item.caption)}</p>
        <small>Credit: ${esc(item.creator)}</small>
        <small>Rights: ${esc(item.rights)}</small>
        <a href="${esc(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">View archive record ↗</a>
      </div>
    </article>`).join('')}</div>
    <p class="historical-gallery-caveat">Images illustrate the named conflict and their own recorded dates; they do not independently verify every event or the atlas's narrative.</p>
  </section>`;
}

function renderDetails() {
  const c = CONFLICTS[state.selected];
  if (!c) {
    $('details').innerHTML = '<div class="playbook-empty"><span class="eyebrow">HISTORICAL PLAYBOOK</span><p class="empty">Select a conflict from the list, globe, or 2D map to open its historical playbook.</p></div>';
    return;
  }
  const y = state.year, now = inYear(c, y);
  const earlier = c.timeline.filter(([d]) => +d.slice(0, 4) < y).pop();
  const isActive = active(c, y);
  const thisYear = now.length
    ? `<ul class="timeline playbook-timeline">${now.map(([d, t]) => `<li class="on"><span>${fmtDate(d)}</span><span>${esc(t)}</span></li>`).join('')}</ul>`
    : `<p class="empty playbook-note">${isActive ? `No dated milestone is recorded for ${y}.` : `This conflict was not active in ${y}.`}${earlier ? ` Previous milestone: ${fmtDate(earlier[0])}, ${esc(earlier[1])}.` : ''}</p>`;
  const partyCards = (party, label, side) => `<section class="playbook-side ${side}"><span class="side-label">${label}</span><div class="party-tags">${party.map(name => `<span class="party-tag">${esc(name)}</span>`).join('')}</div></section>`;
  $('details').innerHTML = `
    <div class="playbook-topline"><span class="eyebrow">HISTORICAL PLAYBOOK</span><span class="playbook-status ${isActive ? 'is-active' : 'is-ended'}">${isActive ? 'Active in selected year' : 'Historical conflict'}</span></div>
    <h3 class="playbook-title">${esc(c.name)}</h3>
    <div class="playbook-meta"><span>${span(c)}</span><span>${esc(c.region)}</span><span>${esc(c.type)}</span></div>
    <div class="playbook-year-focus"><div><span class="eyebrow">YEAR IN FOCUS</span><strong>${y}</strong></div><div class="playbook-focus-copy">${now.length ? `${now.length} recorded milestone${now.length === 1 ? '' : 's'} for this conflict in ${y}.` : `No dated milestone is indexed for this conflict in ${y}.`}</div></div>
    ${renderHistoricalGallery(c, y)}
    <section class="playbook-section">
      <h4><span class="playbook-step">01</span> Parties involved</h4>
      <p class="playbook-intro">The sides below follow the atlas record; non-state groups and historical entities may not correspond directly to modern countries.</p>
      <div class="playbook-sides">${partyCards(c.a, 'Side A · recorded parties', 'side-a')}${partyCards(c.b, 'Side B · recorded parties', 'side-b')}</div>
    </section>
    <section class="playbook-section">
      <h4><span class="playbook-step">02</span> Why it happened</h4>
      <p class="playbook-narrative">${esc(c.why)}</p>
    </section>
    <section class="playbook-section">
      <h4><span class="playbook-step">03</span> Turning points</h4>
      ${thisYear}
      <ul class="timeline playbook-timeline">${c.timeline.map(([d, t]) => {
        const yr = +d.slice(0, 4), focused = yr === y;
        const label = yr >= MIN ? `<button data-year="${yr}" aria-label="Jump to ${yr}">${fmtDate(d)}</button>` : `<span>${fmtDate(d)}</span>`;
        return `<li class="${focused ? 'on' : ''}">${label}<span>${esc(t)}</span></li>`;
      }).join('')}</ul>
    </section>
    <section class="playbook-section playbook-aftermath">
      <h4><span class="playbook-step">04</span> Outcome & aftermath</h4>
      <p class="playbook-narrative">${esc(c.outcome)}</p>
      <p class="playbook-caveat">Historical note: this is the outcome summary currently recorded in the atlas, not a complete account of every long-term consequence. Interpretations and responsibility may be disputed; check primary and scholarly sources before citing.</p>
    </section>
    <div class="playbook-footer"><span>Map key</span><span class="key-a">Side A</span><span class="key-b">Side B</span><span class="key-host">Conflict location</span><p>Selecting this playbook highlights the mapped parties and conflict location on both maps where modern-border matching is available.</p></div>
    <h4 class="playbook-reading">Further reading</h4>
    <p><a href="https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(c.name)}" target="_blank" rel="noopener noreferrer">Search references for this conflict ↗</a></p>`;
  $('details').querySelectorAll('.historical-image-card img').forEach(img => {
    img.addEventListener('error', () => {
      const card = img.closest('.historical-image-card');
      card?.classList.add('image-load-failed');
      img.remove();
      const fallback = card?.querySelector('.historical-image-fallback');
      if (fallback) fallback.hidden = false;
    }, { once: true });
  });
}
function renderGlobe(list) {
  const c = CONFLICTS[state.selected];
  const count = $('globeCounter');
  if (count) count.textContent = `${list.length} active conflict${list.length === 1 ? '' : 's'} · ${state.year}`;
  const brief = $('globeBrief');
  if (brief) {
    if (!c) {
      brief.innerHTML = '<span class="eyebrow">SELECTED CONFLICT</span><p>Select a conflict to inspect its recorded parties, causes, turning points and aftermath.</p>';
    } else {
      const milestones = inYear(c, state.year);
      brief.innerHTML = `<div class="globe-brief-head"><div><span class="eyebrow">HISTORICAL PLAYBOOK · YEAR IN FOCUS</span><h3>${esc(c.name)}</h3><p class="globe-brief-meta">${span(c)} · ${esc(c.region)} · ${esc(c.type)}</p></div><span class="globe-year-chip">${state.year}</span></div>
        <div class="globe-parties"><div class="globe-party side-a"><span>Side A · atlas record</span><strong>${esc(c.a.join(', '))}</strong></div><div class="globe-party side-b"><span>Side B · atlas record</span><strong>${esc(c.b.join(', '))}</strong></div></div>
        <div class="globe-context-grid"><section><span class="eyebrow">WHY IT HAPPENED</span><p>${esc(c.why)}</p></section><section><span class="eyebrow">OUTCOME & AFTERMATH</span><p>${esc(c.outcome)}</p></section></div>
        <div class="globe-milestone">${milestones.length ? `<span class="eyebrow">RECORDED MILESTONE · ${state.year}</span><p>${esc(milestones.map(item => item[1]).join(' · '))}</p>` : `<span class="eyebrow">TIMELINE NOTE</span><p>No milestone for ${state.year} is recorded in this conflict's current atlas timeline.</p>`}</div>
        <p class="globe-data-note">These are the atlas's condensed notes, not independently re-verified historical conclusions. Consult the full playbook and cited operation records below.</p>`;
    }
  }
  if (!globe) return;
  const heat = globeHeatOn && window.Insights ? window.Insights.warHeat(state.year) : null;
  const heatMax = heat ? Math.max(1, ...heat.values()) : 1;
  $('globeLegend').hidden = !!heat;
  if (heat && count) count.textContent = `War heat to ${state.year}: redder = more wars (max ${heatMax})`;
  globe.polygonCapColor(f => {
      const n = f.properties.name;
      if (heat) return heat.has(n) ? `rgba(255,${Math.round(205 - 170 * Math.sqrt(heat.get(n) / heatMax))},70,.9)` : 'rgba(24,48,77,.68)';
      if (c?.shapesA.has(n)) return 'rgba(255,111,104,.88)';
      if (c?.shapesB.has(n)) return 'rgba(71,191,255,.88)';
      if (c?.host === n) return 'rgba(255,209,102,.88)';
      return 'rgba(24,48,77,.68)';
    })
    .polygonAltitude(f => {
      const n = f.properties.name;
      if (heat) return 0.004 + 0.05 * (heat.get(n) || 0) / heatMax;
      return c && (c.shapesA.has(n) || c.shapesB.has(n) || c.host === n) ? 0.018 : 0.004;
    })
    .pointsData(list.map(x => ({ lat: x.lat, lng: x.lng, id: x.id, label: x.name, on: x.id === state.selected, type: x.type, start: x.start, end: x.end })))
    .pointAltitude(d => d.on ? 0.18 : 0.035)
    .pointRadius(d => d.on ? 0.78 : 0.34)
    .pointColor(d => d.on ? '#fff3bd' : (d.type === 'interstate' || d.type === 'intervention' ? '#ff8378' : '#ffc85a'))
    .pointLabel(d => {
      const item = CONFLICTS[d.id];
      return `<div class="globe-tooltip"><b>${esc(d.label)}</b><span>${d.start}–${d.end == null ? 'ongoing' : d.end} · ${esc(d.type)}</span><span><i class="tooltip-a">A</i> ${esc(item.a.join(', '))}</span><span><i class="tooltip-b">B</i> ${esc(item.b.join(', '))}</span><small>${esc(item.why)}</small><small>Click to open historical playbook</small></div>`;
    })
    .ringsData(list.map(item => ({ lat: item.lat, lng: item.lng, maxRadius: item.id === state.selected ? 5.8 : 1.8, id: item.id, selected: item.id === state.selected })))
    .ringColor(d => t => d.selected ? `rgba(255,209,102,${(1-t)*0.9})` : `rgba(255,112,99,${(1-t)*0.32})`)
    .ringPropagationSpeed( d => d.selected ? 1.8 : 0.65 )
    .ringRepeatPeriod(d => d.selected ? 1250 : 2600);
  const selectedRings = list.filter(item => item.id === state.selected);
  // The globe API uses animated arcs for visual links only; these do not claim exact attack routes.
  const partyLinks = c ? [
    ...[...c.shapesA].map(name => ({ name, side: 'a', anchor: countryAnchors.get(name) })),
    ...[...c.shapesB].map(name => ({ name, side: 'b', anchor: countryAnchors.get(name) }))
  ].filter(item => item.anchor && !(item.anchor.lat === c.lat && item.anchor.lng === c.lng))
    .slice(0, 8).map(item => ({
      startLat: item.anchor.lat, startLng: item.anchor.lng, endLat: c.lat, endLng: c.lng,
      side: item.side, party: item.name, conflict: c.name
    })) : [];
  const attacks = globeAttacksOn && window.Insights ? window.Insights.attackArcs(state.year) : [];
  globe.arcsData([...(globeLinksOn ? partyLinks : []), ...attacks])
    .arcLabel(d => d.label || `${esc(d.party)} · ${esc(d.conflict)}`)
    .arcStartLat('startLat').arcStartLng('startLng').arcEndLat('endLat').arcEndLng('endLng')
    .arcColor(d => d.side === 'x' ? ['rgba(255,240,180,.95)','rgba(255,45,45,.95)'] : d.side === 'a' ? ['rgba(255,116,110,.9)','rgba(255,116,110,.12)'] : ['rgba(84,191,255,.9)','rgba(84,191,255,.12)'])
    .arcStroke(d => d.side === 'x' ? 0.9 : d.side === 'a' ? 0.7 : 0.55)
    .arcAltitudeAutoScale(0.42).arcCurveResolution(48)
    .arcDashLength(0.38).arcDashGap(0.2).arcDashInitialGap(d => d.side === 'a' ? 0.1 : 0.55)
    .arcDashAnimateTime(d => d.side === 'a' ? 1600 : 2200);
  globe.labelsData(globeLabelsOn && c ? [{ lat: c.lat, lng: c.lng, text: c.name }] : [])
    .labelLat('lat').labelLng('lng').labelText('text')
    .labelSize(1.25).labelDotRadius(0.32).labelAltitude(0.035)
    .labelColor(() => 'rgba(255,244,208,.98)').labelResolution(2);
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
  $('play').textContent = 'Play year by year';
}

function initGlobe() {
  const el = $('globe');
  try {
    globe = Globe()(el)
      .backgroundColor('#030813')
      .showAtmosphere(true).atmosphereColor('#378bd8').atmosphereAltitude(0.19)
      .width(el.clientWidth).height(el.clientHeight)
      .polygonsData(COUNTRIES.features)
      .polygonSideColor(() => 'rgba(18,42,70,.72)')
      .polygonStrokeColor(() => 'rgba(133,180,228,.62)')
      .polygonAltitude(0.008)
      .polygonCapColor(() => 'rgba(40,70,105,.75)')
      .polygonLabel(f => esc(f.properties.name))
      .pointLat('lat').pointLng('lng')
      .pointAltitude(d => d.on ? 0.15 : 0.035)
      .pointRadius(d => d.on ? 0.78 : 0.42)
      .pointColor(d => d.on ? '#ffffff' : '#ffd166')
      .pointLabel(d => esc(d.label))
      .ringsData([])
      .ringLat('lat').ringLng('lng').ringMaxRadius('maxRadius')
      .ringColor(() => t => `rgba(255,209,102,${1-t})`)
      .ringPropagationSpeed(1.6).ringRepeatPeriod(1500)
      .arcsData([]).arcStartLat('startLat').arcStartLng('startLng').arcEndLat('endLat').arcEndLng('endLng')
      .arcColor(d => d.side === 'a' ? '#ff746e' : '#54bfff')
      .arcDashLength(0.38).arcDashGap(0.2).arcDashAnimateTime(1800)
      .labelsData([]).labelLat('lat').labelLng('lng').labelText('text')
      .onPointClick(d => select(d.id, true));
    globe.globeMaterial().color.set('#0b2440');
    globe.globeMaterial().emissive.set('#061326');
    globe.globeMaterial().emissiveIntensity = 0.24;
    globe.pointOfView({ lat: 22, lng: 18, altitude: 2.25 }, 0);
    const controls = globe.controls();
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    $('globeRotate').addEventListener('click', () => {
      controls.autoRotate = !controls.autoRotate;
      controls.autoRotateSpeed = 0.42;
      $('globeRotate').setAttribute('aria-pressed', String(controls.autoRotate));
      $('globeRotate').textContent = controls.autoRotate ? 'Ⅱ Pause rotation' : '⟳ Auto-rotate';
    });
    $('globeLinks').addEventListener('click', () => {
      globeLinksOn = !globeLinksOn;
      $('globeLinks').setAttribute('aria-pressed', String(globeLinksOn));
      renderGlobe(CONFLICTS.filter(item => active(item, state.year) && matches(item)));
    });
    const redraw = () => renderGlobe(CONFLICTS.filter(item => active(item, state.year) && matches(item)));
    $('globeAttacks').addEventListener('click', () => {
      globeAttacksOn = !globeAttacksOn;
      $('globeAttacks').setAttribute('aria-pressed', String(globeAttacksOn));
      redraw();
    });
    $('globeHeat').addEventListener('click', () => {
      globeHeatOn = !globeHeatOn;
      $('globeHeat').setAttribute('aria-pressed', String(globeHeatOn));
      redraw();
    });
    $('globeFull').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.querySelector('.globe-scene').requestFullscreen?.();
    });
    $('globeLabels').addEventListener('click', () => {
      globeLabelsOn = !globeLabelsOn;
      $('globeLabels').setAttribute('aria-pressed', String(globeLabelsOn));
      renderGlobe(CONFLICTS.filter(item => active(item, state.year) && matches(item)));
    });
    $('globeHome').addEventListener('click', () => {
      controls.autoRotate = false;
      $('globeRotate').setAttribute('aria-pressed', 'false');
      $('globeRotate').textContent = '⟳ Auto-rotate';
      globe.pointOfView({ lat: 22, lng: 18, altitude: 2.25 }, 900);
    });
    const resize = () => {
      if (!globe) return;
      globe.width(Math.max(1, el.clientWidth)).height(Math.max(1, el.clientHeight));
    };
    if ('ResizeObserver' in window) new ResizeObserver(resize).observe(el);
    else window.addEventListener('resize', resize, { passive: true });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) controls.autoRotate = false;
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
const TYPE_COLORS = { interstate: '#ff746e', civil: '#ffd166', independence: '#5fd7a3', intervention: '#c39bff' };
const hiddenTypes = new Set();
const GRAPH = { W: 1000, H: 150, left: 12, right: 12, top: 12, bottom: 28 };
let graphData = null;
const graphX = i => GRAPH.left + i * (GRAPH.W - GRAPH.left - GRAPH.right) / (MAX - MIN);

function renderYearGraph() {
  if (!$('yearGraph')) return;
  const { W, H, left, right, top, bottom } = GRAPH;
  const years = Array.from({ length: MAX - MIN + 1 }, (_, i) => MIN + i);
  const lists = years.map(year => CONFLICTS.filter(c => active(c, year) && matches(c)));
  const byType = Object.fromEntries(Object.keys(TYPE_COLORS).map(t => [t, lists.map(l => l.filter(c => c.type === t).length)]));
  const total = lists.map(l => l.length);
  const max = Math.max(1, ...total);
  const py = v => H - bottom - v / max * (H - top - bottom);
  const path = values => values.map((v, i) => (i ? 'L' : 'M') + graphX(i).toFixed(2) + ',' + py(v).toFixed(2)).join(' ');
  graphData = { lists, byType, total };
  $('yearGraphGrid').innerHTML = [0, .25, .5, .75, 1].map(r => `<line x1="${left}" y1="${py(r * max)}" x2="${W - right}" y2="${py(r * max)}" />`).join('');
  $('yearGraphLine').setAttribute('d', path(total));
  $('yearGraphArea').setAttribute('d', `${path(total)} L${graphX(MAX - MIN)},${H - bottom} L${graphX(0)},${H - bottom} Z`);
  $('yearGraphTypes').innerHTML = Object.entries(byType).filter(([t]) => !hiddenTypes.has(t))
    .map(([t, v]) => `<path d="${path(v)}" stroke="${TYPE_COLORS[t]}" />`).join('');
  // Shade the years covered by the selected conflict.
  const c = CONFLICTS[state.selected], band = $('yearGraphBand');
  const from = c ? Math.max(MIN, c.start) - MIN : 0, to = c ? endOf(c) - MIN : 0;
  band.setAttribute('x', c ? graphX(from) : 0);
  band.setAttribute('width', c ? Math.max(4, graphX(to) - graphX(from)) : 0);
  const i = state.year - MIN, cx = graphX(i);
  // A zero-length stroke stays round although the SVG is stretched.
  $('yearGraphPoints').innerHTML = `<path class="current" d="M${cx},${py(total[i])}h0.01" />`;
  $('yearGraphCursor').setAttribute('x1', cx); $('yearGraphCursor').setAttribute('x2', cx);
  $('graphSummary').textContent = `${total[i]} active in ${state.year} · peak ${max}${c ? ` · shaded: ${c.name}` : ''}`;
  $('graphLegend').innerHTML = '<span><i style="background:#66b7ff"></i>All conflicts</span>' + Object.entries(TYPE_COLORS)
    .map(([t, col]) => `<button type="button" data-type="${t}" aria-pressed="${!hiddenTypes.has(t)}"><i style="background:${col}"></i>${t} ${byType[t][i]}</button>`).join('');
}
function graphIndex(event) {
  const rect = $('yearGraph').getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * GRAPH.W;
  return Math.max(0, Math.min(MAX - MIN, Math.round((x - GRAPH.left) / (GRAPH.W - GRAPH.left - GRAPH.right) * (MAX - MIN))));
}
$('yearGraph').addEventListener('click', event => { stop(); setYear(MIN + graphIndex(event)); });
$('yearGraph').addEventListener('pointermove', event => {
  const i = graphIndex(event), tip = $('graphTip'), began = graphData.lists[i].filter(c => c.start === MIN + i);
  tip.innerHTML = `<b>${MIN + i}: ${graphData.total[i]} active</b>${began.length ? '<br>Began: ' + esc(began.map(c => c.name).join(', ')) : ''}`;
  tip.hidden = false;
  tip.style.left = Math.min(Math.max(0, i / (MAX - MIN) * 100), 72) + '%';
});
$('yearGraph').addEventListener('pointerleave', () => { $('graphTip').hidden = true; });
$('graphLegend').addEventListener('click', event => {
  const b = event.target.closest('[data-type]');
  if (!b) return;
  hiddenTypes[hiddenTypes.has(b.dataset.type) ? 'delete' : 'add'](b.dataset.type);
  renderYearGraph();
});
['search', 'region', 'type', 'country'].forEach(id => $(id).addEventListener('input', render));
$('reset').onclick = () => { ['search', 'region', 'type', 'country'].forEach(id => $(id).value = ''); render(); };
$('year').addEventListener('input', e => { stop(); setYear(+e.target.value); });
$('prev').onclick = () => { stop(); setYear(state.year - 1); };
$('next').onclick = () => { stop(); setYear(state.year + 1); };
$('play').onclick = () => {
  if (state.play) return stop();
  if (state.year === MAX) setYear(MIN);
  $('play').textContent = 'Pause playback';
  state.play = setInterval(() => state.year >= MAX ? stop() : setYear(state.year + 1), 4000);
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
