'use strict';
/* Snapshot-first overview and dataset analytics. No live-feed claims or third-party API keys. */
(function () {
  const el = id => document.getElementById(id);
  const escDash = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const latestYear = EVENTS.reduce((max, event) => Math.max(max, Number(event.Year) || 0), MIN);
  const fmtCount = value => Number(value || 0).toLocaleString('en-US');

  function barRows(counts, emptyText) {
    const rows = [...counts.entries()].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0]));
    const max = Math.max(1, ...rows.map(row => row[1]));
    if (!rows.length) return '<p class="empty">' + escDash(emptyText) + '</p>';
    return rows.map(([label, count]) => '<div class="bar-row"><div class="bar-label"><span>' + escDash(label) + '</span><b>' + fmtCount(count) + '</b></div><div class="bar-track" role="img" aria-label="' + escDash(label) + ': ' + fmtCount(count) + ' records"><i style="width:' + Math.max(2, count / max * 100) + '%"></i></div></div>').join('');
  }

  function renderDashboard() {
    if (!el('situationDashboard') || typeof state === 'undefined') return;
    const year = state.year;
    const conflicts = CONFLICTS.filter(c => active(c, year) && matches(c));
    const allInYear = EVENTS.filter(e => Number(e.Year) === year);
    const q = el('search').value.trim().toLowerCase();
    const country = el('country').value;
    const operations = allInYear.filter(e => (!q || Object.values(e).join(' ').toLowerCase().includes(q)) && eventMatchesCountry(e, country));
    const regions = new Map(), types = new Map(), actionTypes = new Map();
    conflicts.forEach(c => regions.set(c.region, (regions.get(c.region) || 0) + 1));
    conflicts.forEach(c => types.set(c.type, (types.get(c.type) || 0) + 1));
    operations.forEach(e => {
      const type = String(e['Type of action'] || 'Unspecified');
      actionTypes.set(type, (actionTypes.get(type) || 0) + 1);
    });
    const started = conflicts.filter(c => c.start === year).length;
    const ended = conflicts.filter(c => c.end === year).length;
    el('dashboardYearBadge').textContent = 'Atlas snapshot · ' + year;
    el('situationDate').textContent = 'Selected year: ' + year;
    const summary = el('situationSummary');
    if (summary) summary.textContent = 'For ' + year + ', the current filters match ' + fmtCount(conflicts.length) + ' conflict records and ' + fmtCount(operations.length) + ' separately indexed operations. These counts describe the atlas dataset, not verified real-time conditions.';
    el('situationMetrics').innerHTML = [
      ['Conflicts active', conflicts.length, 'Records spanning ' + year],
      ['Operations indexed', operations.length, 'Separately indexed event records'],
      ['Regions represented', regions.size, 'Regions in matching conflict records'],
      ['Started / ended', started + ' / ' + ended, 'Recorded starts / ends in ' + year]
    ].map(([label, value, note]) => '<article class="metric-card"><span>' + escDash(label) + '</span><strong>' + escDash(value) + '</strong><small>' + escDash(note) + '</small></article>').join('');
    el('regionBreakdown').innerHTML = barRows(regions, 'No matching conflicts for this year and filter selection.');
    el('typeBreakdownTotal').textContent = fmtCount(conflicts.length) + ' records';
    el('typeBreakdown').innerHTML = barRows(types, 'No conflict records match this selection.');
    el('actionBreakdownTotal').textContent = fmtCount(operations.length) + ' records';
    el('actionBreakdown').innerHTML = barRows(actionTypes, 'No operations are indexed for this year and search/country selection.');

    const latestEvents = EVENTS.filter(e => Number(e.Year) === latestYear).slice().reverse().slice(0, 5);
    el('recentOperationsYear').textContent = 'Latest indexed year: ' + latestYear;
    el('recentOperations').innerHTML = latestEvents.length ? latestEvents.map(e => {
      const source = /^https:\/\/\S+/i.test(String(e['Source URL'] || '')) ? String(e['Source URL']) : '';
      let host = '';
      try { host = new URL(source).hostname.replace(/^www\./, ''); } catch (_) {}
      return '<article class="recent-operation"><div class="recent-operation-top"><span class="operation-year">' + escDash(e.Year) + '</span><span>' + escDash(e['Type of action'] || 'Operation') + '</span></div><strong>' + escDash(e['Event / operation']) + '</strong><p>' + escDash(e['Date / period']) + ' · ' + escDash(e['Attacking state(s)']) + ' → ' + escDash(e['Target state / territory']) + '</p><small>' + escDash(e['Context / caveat']) + '</small>' + (source ? '<a href="' + escDash(source) + '" target="_blank" rel="noopener noreferrer">Open recorded source' + (host ? ' · ' + escDash(host) : '') + ' ↗</a>' : '<span class="source-missing">No source URL recorded</span>') + '</article>';
    }).join('') : '<p class="empty">No operation records are available yet.</p>';
  }

  window.addEventListener('atlas:render', renderDashboard);
  ['search','country'].forEach(id => el(id)?.addEventListener('input', renderDashboard));
  renderDashboard();
})();
