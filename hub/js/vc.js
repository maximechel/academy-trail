// ════════════════════════════════════════════════════
//  ONGLET VITESSE ASCENSIONNELLE
//  Version de secours (lecture seule) si le module complet js/vc/vc-app.js ne s'est pas chargé.
// ════════════════════════════════════════════════════
function renderVC() {
  if (window.renderVCFull) return window.renderVCFull(); // version complète (js/vc/vc-app.js)
  const a = curAthlete(); if (!a) return;
  const tests = H.vc.filter(t => t.athlete_id === a.id).sort((x, y) => y.test_date.localeCompare(x.test_date));
  const done = tests.filter(t => t.results);
  const last = done[0], prev = done[1];
  const chip = (label, v, unit, sub, color) => `<div class="stat-chip" style="border-left-color:${color}"><div class="sc-label">${label}</div><div class="sc-val">${v}<span class="sc-unit">${unit}</span></div><div class="sc-sub">${sub || ''}</div></div>`;
  $('#panel-vc').innerHTML = `
    <div class="page-header">
      <h1 style="font-size:1.15rem">Vitesse critique ascensionnelle</h1>
      <div class="page-actions"><a class="btn btn-primary" target="_blank" rel="noopener" href="${VC_APP_URL}#/athlete/${a.id}/new">+ Nouveau test (appli VC)</a></div>
    </div>
    <div class="alert alert-info"><span>ℹ️</span><span>Les tests en côte (fichiers .fit 9 · 6 · 3 min) se créent dans l'appli VC ascensionnelle, qui partage les mêmes athlètes. Ils apparaissent ici automatiquement après enregistrement et rechargement.</span></div>
    ${last ? `<div class="stat-grid">
      ${chip('VC ascensionnelle', fmtN(last.results.vc, 0), 'm/h', 'vs précédent : ' + (prev ? deltaHTML(last.results.vc, prev.results.vc, true) : '—'), '#2563eb')}
      ${chip("D'asc", fmtN(last.results.dprime, 0), 'm', fmtDate(last.test_date), '#7c3aed')}
      ${last.results.zones ? chip('Limite Z1', fmtN(last.results.zones[0].to, 0), 'm/h', 'Z2 jusqu\'à ' + fmtN(last.results.zones[1].to, 0) + ' m/h', '#22c55e') : ''}
    </div>` : ''}
    ${done.length >= 2 ? `<div class="card"><div class="card-header"><h2>Évolution de la VC ascensionnelle</h2></div><div class="chart-sm"><canvas id="vc-trend"></canvas></div></div>` : ''}
    ${tests.length ? `<div class="card"><div class="card-header"><h2>Historique des tests</h2></div><div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Côte</th><th>Pente</th><th>VC (m/h)</th><th>D'asc (m)</th><th>Limite Z1 (m/h)</th><th></th></tr></thead>
      <tbody>${tests.map(t => `<tr><td>${fmtDate(t.test_date)}</td><td>${esc(t.location || '—')}</td><td>${t.slope_test_pct != null ? fmtN(t.slope_test_pct, 1) + ' %' : '—'}</td>
        <td><strong>${t.results ? fmtN(t.results.vc, 0) : '—'}</strong></td><td>${t.results ? fmtN(t.results.dprime, 0) : '—'}</td>
        <td>${t.results?.zones ? fmtN(t.results.zones[0].to, 0) : '—'}</td>
        <td><a class="btn btn-secondary btn-sm" target="_blank" rel="noopener" href="${VC_APP_URL}#/athlete/${a.id}/${t.id}">Ouvrir</a></td></tr>`).join('')}</tbody></table></div></div>`
    : `<div class="empty"><div class="ei">⛰️</div><h3>Aucun test en côte</h3><p>Lance un test depuis le bouton ci-dessus.</p></div>`}`;
  if (done.length >= 2) {
    const pts = done.slice().reverse().map(t => ({ d: t.test_date, v: Math.round(t.results.vc) }));
    trendChart('vc-trend', pts, 'VC ascensionnelle', 'm/h', '#7c3aed', true);
  }
}
