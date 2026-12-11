// ════════════════════════════════════════════════════
//  ONGLET FORCE — force maximale isométrique en squat (plateformes gauche / droite)
//  Définitions alignées sur les rapports Kinvent :
//   - total = gauche + droite ; asymétrie = |G − D| / max(G, D) ; force relative = total / masse (N/kg)
// ════════════════════════════════════════════════════
const FORCE_METRICS = [
  { k: 'total', label: 'Pic de force total', unit: 'N', up: true },
  { k: 'rel', label: 'Force relative', unit: 'N/kg', up: true },
  { k: 'asym', label: 'Asymétrie de force', unit: '%', up: false },
  { k: 'rfd', label: 'RFD max (total)', unit: 'N/s', up: true },
  { k: 'f100', label: 'Force à 100 ms', unit: 'N', up: true },
  { k: 'f250', label: 'Force à 250 ms', unit: 'N', up: true },
];
function forceCalc(t) {
  const m = t.metrics || {}, L = m.peakL, R = m.peakR, bw = t.body_weight_kg;
  const total = L != null && R != null ? L + R : null;
  const asym = L != null && R != null && Math.max(L, R) > 0 ? Math.abs(L - R) / Math.max(L, R) * 100 : null;
  const rfd = m.rfdL != null && m.rfdR != null ? m.rfdL + m.rfdR : null;
  const rfdAsym = m.rfdL != null && m.rfdR != null && Math.max(m.rfdL, m.rfdR) > 0 ? Math.abs(m.rfdL - m.rfdR) / Math.max(m.rfdL, m.rfdR) * 100 : null;
  return { total, asym, rfdAsym, rfd, rel: total != null && bw ? total / bw : null, f100: m.f100 ?? null, f250: m.f250 ?? null, weaker: L != null && R != null && L !== R ? (L < R ? 'gauche' : 'droite') : null };
}
const asymPill = a => a == null ? '—' : `<span class="pill ${a < 10 ? 'pill-ok' : a < 15 ? 'pill-warn' : 'pill-bad'}">${fmtN(a, 1)} %</span>`;
let forceMetric = 'total';

function renderForce() {
  const a = curAthlete(); if (!a) return;
  const tests = H.force.filter(t => t.athlete_id === a.id).sort((x, y) => y.test_date.localeCompare(x.test_date));
  const calc = tests.map(forceCalc);
  const last = tests[0] ? calc[0] : null, prev = tests[1] ? calc[1] : null;
  const chip = (label, v, unit, d, color) => `<div class="stat-chip" style="border-left-color:${color}"><div class="sc-label">${label}</div><div class="sc-val">${v}<span class="sc-unit">${unit}</span></div><div class="sc-sub">${d || ''}</div></div>`;

  $('#panel-force').innerHTML = `
    <div class="page-header">
      <h1 style="font-size:1.15rem">Force maximale isométrique — squat</h1>
      <div class="page-actions"><button class="btn btn-primary" onclick="openForceModal()">+ Nouveau test</button></div>
    </div>
    ${last ? `<div class="stat-grid">
      ${chip('Pic de force total', fmtN(last.total, 0), 'N', 'vs précédent : ' + (prev ? deltaHTML(last.total, prev.total, true) : '—'), '#2563eb')}
      ${chip('Force relative', fmtN(last.rel, 1), 'N/kg', 'vs précédent : ' + (prev ? deltaHTML(last.rel, prev.rel, true) : '—'), '#0ea5e9')}
      ${chip('Asymétrie G/D', last.asym == null ? '—' : fmtN(last.asym, 1), '%', last.weaker ? 'côté ' + last.weaker + ' plus faible' : '', last.asym == null ? '#94a3b8' : last.asym < 10 ? '#22c55e' : last.asym < 15 ? '#f97316' : '#ef4444')}
      ${chip('RFD max', fmtN(last.rfd, 0), 'N/s', last.rfdAsym != null ? 'asymétrie RFD ' + fmtN(last.rfdAsym, 1) + ' %' : '', '#7c3aed')}
    </div>` : ''}
    ${tests.length >= 2 ? `<div class="card"><div class="card-header"><h2>Suivi de l'évolution</h2>
        <select id="force-metric" class="form-control" style="width:auto;padding:.25rem .5rem" onchange="forceMetric=this.value;drawForceTrend()">
          ${FORCE_METRICS.map(m => `<option value="${m.k}" ${m.k === forceMetric ? 'selected' : ''}>${m.label}</option>`).join('')}</select></div>
      <div class="chart-sm"><canvas id="force-trend"></canvas></div></div>`
      : (tests.length ? '<p class="hint">La courbe d\'évolution apparaîtra à partir du deuxième test.</p>' : '')}
    ${tests.length ? `<div class="card"><div class="card-header"><h2>Historique des tests</h2></div><div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Poids (kg)</th><th>Angle genou</th><th>Gauche (N)</th><th>Droite (N)</th><th>Total (N)</th><th>N/kg</th><th>Asym.</th><th>RFD max</th><th>Δ total</th><th></th></tr></thead>
      <tbody>${tests.map((t, i) => { const c = calc[i], m = t.metrics || {}; return `<tr>
        <td>${fmtDate(t.test_date)}</td><td>${fmtN(t.body_weight_kg, 1)}</td><td>${t.knee_angle_deg != null ? fmtN(t.knee_angle_deg, 0) + '°' : '—'}</td>
        <td>${fmtN(m.peakL, 1)}</td><td>${fmtN(m.peakR, 1)}</td><td><strong>${fmtN(c.total, 1)}</strong></td><td>${fmtN(c.rel, 1)}</td>
        <td>${asymPill(c.asym)}</td><td>${fmtN(c.rfd, 0)}</td><td>${tests[i + 1] ? deltaHTML(c.total, calc[i + 1].total, true) : '—'}</td>
        <td style="white-space:nowrap"><button class="btn-icon" onclick="openForceModal('${t.id}')" title="Modifier">✏️</button><button class="btn-icon" onclick="deleteForce('${t.id}')" title="Supprimer">🗑</button></td></tr>`; }).join('')}</tbody></table></div></div>`
    : `<div class="empty"><div class="ei">🏋️</div><h3>Aucun test de force</h3><p>Saisis les valeurs du rapport de la plateforme pour démarrer le suivi.</p></div>`}`;
  if (tests.length >= 2) drawForceTrend();
}
function drawForceTrend() {
  const a = curAthlete(); if (!a) return;
  const def = FORCE_METRICS.find(m => m.k === forceMetric) || FORCE_METRICS[0];
  const tests = H.force.filter(t => t.athlete_id === a.id).sort((x, y) => x.test_date.localeCompare(y.test_date));
  const pts = tests.map(t => ({ d: t.test_date, v: forceCalc(t)[def.k] })).filter(p => p.v != null);
  trendChart('force-trend', pts, def.label, def.unit, '#2563eb', true);
}

function openForceModal(id) {
  const a = curAthlete(); if (!a) return;
  const t = id ? H.force.find(x => x.id === id) : null, m = t?.metrics || {};
  const inp = (key, label, val, step = 'any', ph = '') => `<div class="form-group"><label class="form-label">${label}</label><input id="fo-${key}" type="number" step="${step}" class="form-control" value="${val ?? ''}" placeholder="${ph}"></div>`;
  openModal(`<h2>${t ? 'Modifier le test de force' : 'Nouveau test de force'}</h2>
    <p class="hint">Squat isométrique : saisis les valeurs du rapport de la plateforme. Total, asymétrie et force relative sont calculés automatiquement.</p>
    <div class="form-grid">
      <div class="form-group"><label class="form-label">Date du test</label><input type="date" id="fo-date" class="form-control" value="${t?.test_date || new Date().toISOString().slice(0, 10)}"></div>
      ${inp('bw', 'Poids de corps (kg)', t?.body_weight_kg ?? a.weight_kg, '.1')}
      ${inp('angle', 'Angle du genou (°)', t?.knee_angle_deg, '1', 'ex. 90')}
      <div></div>
      <div class="section-title">Pic de force (N)</div>
      ${inp('peakL', 'Gauche *', m.peakL)}${inp('peakR', 'Droite *', m.peakR)}
      <div class="section-title">Cinétique de la force (facultatif)</div>
      ${inp('rfdL', 'Pic RFD gauche (N/s)', m.rfdL)}${inp('rfdR', 'Pic RFD droite (N/s)', m.rfdR)}
      ${inp('f100', 'Force à 100 ms (N)', m.f100)}${inp('f250', 'Force à 250 ms (N)', m.f250)}
      ${inp('mean', 'Force moyenne (N)', m.mean)}${inp('tpeak', 'Temps jusqu\'au pic (s)', m.tPeak)}
      <div class="form-group full"><label class="form-label">Notes</label><textarea id="fo-notes" rows="2" class="form-control" style="font-family:inherit">${esc(t?.notes)}</textarea></div>
    </div>
    <div class="modal-actions"><button class="btn btn-secondary" onclick="closeModal()">Annuler</button><button class="btn btn-primary" onclick="saveForce('${t ? t.id : ''}')">Enregistrer</button></div>`);
}
async function saveForce(id) {
  const a = curAthlete(); if (!a) return;
  const g = k => num($('#fo-' + k).value);
  const peakL = g('peakL'), peakR = g('peakR');
  if (!(peakL > 0) || !(peakR > 0)) return toast('Les pics de force gauche et droite sont requis.', true);
  const date = $('#fo-date').value; if (!date) return toast('La date est requise.', true);
  const metrics = { peakL, peakR }; [['rfdL', 'rfdL'], ['rfdR', 'rfdR'], ['f100', 'f100'], ['f250', 'f250'], ['mean', 'mean'], ['tPeak', 'tpeak']].forEach(([k, f]) => { const v = g(f); if (v != null) metrics[k] = v; });
  const row = { athlete_id: a.id, test_date: date, test_type: 'squat_iso', body_weight_kg: g('bw'), knee_angle_deg: g('angle'), metrics, notes: $('#fo-notes').value.trim() || null };
  try {
    if (id) { const r = await run('Test de force', () => H.sb.from('force_tests').update(row).eq('id', id).select().single()); H.force[H.force.findIndex(x => x.id === id)] = r.data; }
    else { const r = await run('Test de force', () => H.sb.from('force_tests').insert(row).select().single()); H.force.push(r.data); }
  } catch { return; }
  closeModal(); renderSide(); renderForce(); toast('Test de force enregistré');
}
async function deleteForce(id) {
  if (!await confirmModal('Supprimer ce test de force ?', 'Le test sera retiré de la liste. Il reste récupérable dans la base.')) return;
  try { await run('Suppression', () => H.sb.from('force_tests').update({ deleted_at: new Date().toISOString() }).eq('id', id)); } catch { return; }
  H.force = H.force.filter(t => t.id !== id); renderSide(); renderForce();
}
