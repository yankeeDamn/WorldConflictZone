'use strict';
/* Country rankings, attack arrows and war heat. Loaded after app.js. */
(function () {
  // Canonical present-day name -> spellings used in the data.
  const NAMES = {
    'United States':['United States','U.S.'], 'United Kingdom':['United Kingdom','Britain','UK'],
    'Russia':['Russia','Russian Empire','Russian SFSR','Soviet Union','Soviet Russia','USSR','Bolsheviks'],
    'Germany':['Germany','German Empire','East Germany'], 'Turkey':['Turkey','Ottoman Empire','Turkish Nationalists'],
    'China':["People's Republic of China",'China','Qing China'], 'Japan':['Japan'], 'France':['France'], 'Italy':['Italy'],
    'Israel':['Israel'], 'Iran':['Iran'], 'Iraq':['Iraq'], 'Pakistan':['Pakistan'], 'India':['India'],
    'Afghanistan':['Afghanistan','Taliban'], 'Syria':['Syria'], 'Lebanon':['Lebanon','Hezbollah'], 'Egypt':['Egypt'],
    'Jordan':['Jordan','Transjordan'], 'Saudi Arabia':['Saudi Arabia'], 'Yemen':['Yemen','Houthis','North Yemen'],
    'Palestine':['Palestine','Palestinian territories','Gaza','Hamas'], 'Ukraine':['Ukraine','Soviet Ukraine'],
    'Poland':['Poland'], 'Serbia':['Serbia','Yugoslavia'], 'Austria-Hungary':['Austria-Hungary'],
    'North Korea':['North Korea'], 'South Korea':['South Korea'], 'Vietnam':['Vietnam','North Vietnam','South Vietnam','Việt Minh'],
    'Cambodia':['Cambodia','Democratic Kampuchea'], 'Thailand':['Thailand'], 'Libya':['Libya'], 'Ethiopia':['Ethiopia'],
    'Eritrea':['Eritrea'], 'Sudan':['Sudan'], 'Uganda':['Uganda'], 'Tanzania':['Tanzania'], 'Rwanda':['Rwanda'],
    'DR Congo':['DR Congo','Democratic Republic of the Congo','Zaire'], 'South Africa':['South Africa'],
    'Armenia':['Armenia'], 'Azerbaijan':['Azerbaijan'], 'Georgia':['Georgia'], 'Finland':['Finland'], 'Belgium':['Belgium'],
    'Netherlands':['Netherlands'], 'Luxembourg':['Luxembourg'], 'Greece':['Greece'], 'Romania':['Romania'],
    'Bulgaria':['Bulgaria'], 'Hungary':['Hungary'], 'Czechoslovakia':['Czechoslovakia'], 'Denmark':['Denmark'],
    'Norway':['Norway'], 'Estonia':['Estonia'], 'Latvia':['Latvia'], 'Lithuania':['Lithuania'], 'Spain':['Spain'],
    'Canada':['Canada'], 'Australia':['Australia'], 'New Zealand':['New Zealand'], 'Philippines':['Philippines'],
    'Indonesia':['Indonesia'], 'Cuba':['Cuba'], 'Venezuela':['Venezuela'], 'Colombia':['Colombia'], 'Ecuador':['Ecuador'],
    'Peru':['Peru'], 'Bolivia':['Bolivia'], 'Paraguay':['Paraguay'], 'Argentina':['Argentina'], 'Panama':['Panama'],
    'Grenada':['Grenada'], 'Honduras':['Honduras'], 'El Salvador':['El Salvador'], 'Cyprus':['Cyprus'], 'Somalia':['Somalia'],
    'Mali':['Mali'], 'Niger':['Niger'], 'Nigeria':['Nigeria'], 'Chad':['Chad'], 'Cameroon':['Cameroon'],
    'Burkina Faso':['Burkina Faso'], 'Mozambique':['Mozambique'], 'Angola':['Angola'], 'Algeria':['Algeria','FLN'],
    'Morocco':['Morocco'], 'Tunisia':['Tunisia'], 'Qatar':['Qatar'], 'Kuwait':['Kuwait'], 'Portugal':['Portugal'], 'Tibet':['Tibet'], 'East Timor':['East Timor']
  };
  // Longest spelling first, so "North Korea" or "South Sudan" is consumed before a shorter name.
  const SPELLINGS = Object.entries(NAMES).flatMap(([c, list]) => list.map(s => [s, c]))
    .concat([['South Sudan', 'South Sudan']]).sort((a, b) => b[0].length - a[0].length);
  // Records whose wording would otherwise credit the wrong country.
  const OVERRIDES = {
    'Normandy landings / D-Day': { t: ['Germany'] },
    'Soviet invasion of Manchuria': { t: ['Japan'] },
    'Bay of Pigs invasion': { a: ['United States'] },
    'Chinese intervention in the Korean War': { t: ['South Korea'] },
    'Greco-Turkish War: Greek advance into Anatolia': { t: ['Turkey'] }
  };

  function countriesIn(text) {
    let rest = String(text || '').replace(/\([^)]*\)/g, ' ');
    const found = new Set();
    SPELLINGS.forEach(([spelling, country]) => {
      const re = new RegExp('(^|[^A-Za-z])' + spelling.replace(/[.]/g, '\\.') + '(?![A-Za-z])', 'g');
      if (re.test(rest)) { found.add(country); rest = rest.replace(re, '$1 '); }
    });
    return [...found];
  }

  const RECORDS = EVENTS.map(e => {
    const fix = OVERRIDES[e['Event / operation']] || {};
    const a = fix.a || countriesIn(e['Attacking state(s)']);
    const mutual = /^each other/i.test(e['Target state / territory'] || '');
    const t = fix.t || (mutual ? a : countriesIn(e['Target state / territory']));
    return { e, year: Number(e.Year), a, t };
  });
  const WARS = CONFLICTS.map(c => ({ c, countries: [...new Set([...c.a, ...c.b].flatMap(countriesIn))] }));

  function period() {
    const mode = $('rankPeriod').value, y = state.year;
    if (mode === 'year') return [y, y];
    if (mode === 'decade') return [Math.floor(y / 10) * 10, Math.min(MAX, Math.floor(y / 10) * 10 + 9)];
    return [MIN, mode === 'upto' ? y : MAX];
  }

  function rankings([from, to]) {
    const stats = new Map();
    const get = n => stats.get(n) || stats.set(n, { name: n, attacks: [], attacked: [], wars: [] }).get(n);
    RECORDS.filter(r => r.year >= from && r.year <= to).forEach(r => {
      r.a.forEach(n => get(n).attacks.push(r));
      r.t.forEach(n => get(n).attacked.push(r));
    });
    WARS.filter(w => w.c.start <= to && (w.c.end ?? MAX) >= from)
      .forEach(w => w.countries.forEach(n => get(n).wars.push(w)));
    return [...stats.values()];
  }

  let picked = null;
  const top = (rows, key) => rows.filter(r => r[key].length)
    .sort((a, b) => b[key].length - a[key].length || a.name.localeCompare(b.name)).slice(0, 10);

  function board(title, rows, key, cls) {
    const list = top(rows, key), max = list[0]?.[key].length || 1;
    return `<section class="rank-board ${cls}"><h3>${title}</h3><ol>${list.map(r =>
      `<li><button type="button" data-country="${esc(r.name)}" aria-pressed="${r.name === picked}"><span class="rank-name">${esc(r.name)}</span><span class="rank-bar"><i style="width:${r[key].length / max * 100}%"></i></span><b>${r[key].length}</b></button></li>`
    ).join('') || '<li class="empty">Nothing recorded in this period.</li>'}</ol></section>`;
  }

  function renderRankings() {
    const range = period(), rows = rankings(range);
    $('rankRange').textContent = range[0] === range[1] ? range[0] : `${range[0]}–${range[1]}`;
    $('rankBoards').innerHTML = board('Most attacks launched', rows, 'attacks', 'atk') +
      board('Most often attacked', rows, 'attacked', 'tgt') + board('Involved in most wars', rows, 'wars', 'war');
    const row = rows.find(r => r.name === picked);
    const ops = (list, key) => list.map(r => `<li><button type="button" data-year="${r.year}">${r.year}</button> ${esc(r.e['Event / operation'])} <span class="meta">${esc((r[key].filter(n => n !== picked).join(', ')) || '')}</span></li>`).join('') || '<li class="empty">None recorded.</li>';
    $('rankDetail').innerHTML = !picked ? '<p class="empty">Select a country to list its attacks, who attacked it, and its wars.</p>'
      : !row ? `<p class="empty">Nothing recorded for ${esc(picked)} in this period.</p>`
      : `<h3>${esc(picked)}</h3><div class="rank-cols">
          <section><h4>Attacks it launched → target</h4><ul>${ops(row.attacks, 't')}</ul></section>
          <section><h4>Attacks against it ← by</h4><ul>${ops(row.attacked, 'a')}</ul></section>
          <section><h4>Wars</h4><ul>${row.wars.map(w => `<li><button type="button" data-year="${Math.max(MIN, w.c.start)}" data-war="${w.c.id}">${span(w.c)}</button> ${esc(w.c.name)}</li>`).join('') || '<li class="empty">None recorded.</li>'}</ul></section></div>`;
  }

  const shapeName = n => shapesFor(n)[0];

  window.Insights = {
    countriesIn,
    // One arrow per attacker/target pair recorded for the year.
    attackArcs(year) {
      const seen = new Map();
      RECORDS.filter(r => r.year === year).forEach(r => r.a.forEach(a => r.t.forEach(t => {
        const from = countryAnchors.get(shapeName(a)), to = countryAnchors.get(shapeName(t));
        if (from && to && a !== t) seen.set(a + '>' + t, {
          startLat: from.lat, startLng: from.lng, endLat: to.lat, endLng: to.lng, side: 'x',
          label: `${esc(a)} → ${esc(t)}<br>${esc(r.e['Event / operation'])}`
        });
      })));
      return [...seen.values()];
    },
    // Number of wars each map shape has been part of up to the year.
    warHeat(year) {
      const heat = new Map();
      WARS.filter(w => w.c.start <= year).forEach(w =>
        new Set(w.countries.flatMap(shapesFor)).forEach(n => heat.set(n, (heat.get(n) || 0) + 1)));
      return heat;
    }
  };

  $('rankPeriod').addEventListener('change', renderRankings);
  $('rankings').addEventListener('click', e => {
    const country = e.target.closest('[data-country]'), jump = e.target.closest('[data-year]');
    if (country) { picked = country.dataset.country; renderRankings(); }
    if (jump) {
      stop();
      if (jump.dataset.war) state.selected = +jump.dataset.war;
      setYear(+jump.dataset.year);
      document.querySelector('.timebar').scrollIntoView({ behavior: 'smooth' });
    }
  });
  window.addEventListener('atlas:render', renderRankings);
  render();
})();
