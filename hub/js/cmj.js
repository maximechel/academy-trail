// ════════════════════════════════════════════════════
//  ONGLET CMJ — suivi longitudinal (test hebdomadaire)
// ════════════════════════════════════════════════════
const CMJ_METRICS = [
  { k: 'h', label: 'Hauteur de saut (vitesse)', unit: 'cm', d: 1, color: '#2563eb', up: true },
  { k: 'bw', label: 'Poids du corps', unit: 'kg', d: 1, color: '#64748b', up: null },
  { k: 'pf', label: 'Force maximale relative', unit: 'N/kg', d: 1, color: '#e63e50', up: true },
  { k: 'rpp', label: 'Puissance maximale relative', unit: 'W/kg', d: 1, color: '#7c3aed', up: true },
  { k: 'vmax', label: 'Vitesse maximale', unit: 'm/s', d: 2, color: '#0ea5e9', up: true },
  { k: 'dec', label: 'Décélération – force max relative', unit: 'N/kg', d: 1, color: '#f59e0b', up: true },
  { k: 'rfdMax', label: 'RFD max', unit: 'N/s', d: 0, color: '#22c55e', up: true },
];
const cmjVal = (t, k) => (t.metrics || {})[k] ?? (k === 'bw' ? t.body_weight_kg : null) ?? null;

function renderCMJ() {
  const a = curAthlete(); if (!a) return;
  const tests = H.cmj.filter(t => t.athlete_id === a.id).sort((x, y) => y.test_date.localeCompare(x.test_date));
  const last = tests[0], prev = tests[1];
  const prev4 = tests.slice(1, 5).map(t => cmjVal(t, 'h')).filter(v => v != null);
  const mean4 = prev4.length ? prev4.reduce((s, v) => s + v, 0) / prev4.length : null;
  const best = tests.length ? Math.max(...tests.map(t => cmjVal(t, 'h') ?? -Infinity)) : null;
  const chip = (label, v, unit, sub, color) => `<div class="stat-chip" style="border-left-color:${color}"><div class="sc-label">${label}</div><div class="sc-val">${v}<span class="sc-unit">${unit}</span></div><div class="sc-sub">${sub || ''}</div></div>`;

  $('#panel-cmj').innerHTML = `
    <div class="page-header">
      <h1 style="font-size:1.15rem">CMJ — suivi longitudinal</h1>
      <div class="page-actions"><button class="btn btn-primary" onclick="openCmjModal()">+ Nouveau test</button></div>
    </div>
    ${last ? `<div class="stat-grid">
      ${chip('Dernière hauteur', fmtN(cmjVal(last, 'h'), 1), 'cm', fmtDate(last.test_date), '#2563eb')}
      ${chip('vs test précédent', prev ? deltaHTML(cmjVal(last, 'h'), cmjVal(prev, 'h'), true) : '—', '', prev ? 'précédent : ' + fmtN(cmjVal(prev, 'h'), 1) + ' cm' : '', '#0ea5e9')}
      ${chip('vs moyenne des 4 précédents', mean4 != null ? deltaHTML(cmjVal(last, 'h'), mean4, true) : '—', '', mean4 != null ? 'moyenne : ' + fmtN(mean4, 1) + ' cm' : '', '#7c3aed')}
      ${chip('Meilleure hauteur', fmtN(best, 1), 'cm', tests.length + ' test(s)', '#22c55e')}
    </div>` : ''}
    ${tests.length >= 2 ? `<div class="cmj-grid">${CMJ_METRICS.map(m => { const vs = tests.map(t => cmjVal(t, m.k)).filter(v => v != null); const cur = vs[0], pv = vs[1];
        return `<div class="mini"><div class="mini-top"><div><div class="mini-label">${m.label}</div><div class="mini-val">${cur != null ? fmtN(cur, m.d) : '—'}<span class="mini-unit">${m.unit}</span></div></div><div class="mini-delta">${pv != null ? deltaHTML(cur, pv, m.up !== false) : ''}</div></div><div class="chart-mini"><canvas id="cmj-c-${m.k}"></canvas></div></div>`; }).join('')}</div>`
      : (tests.length ? '<p class="hint">Les courbes d\'évolution apparaîtront à partir du deuxième test.</p>' : '')}
    ${tests.length ? `<div class="hist-card"><div class="hist-head"><h2>Historique des tests</h2><span class="hist-count">${tests.length} test${tests.length > 1 ? 's' : ''}</span></div><div class="hist-scroll"><table class="hist">
      <thead><tr><th class="hist-date">Date</th>${CMJ_METRICS.map(m => `<th>${m.label}<span>${m.unit}</span></th>`).join('')}<th></th></tr></thead>
      <tbody>${tests.map((t, i) => `<tr><td class="hist-date"><span class="date-pill">${fmtDate(t.test_date)}</span></td>${CMJ_METRICS.map(m => { const v = cmjVal(t, m.k), p = tests[i + 1] ? cmjVal(tests[i + 1], m.k) : null;
          return `<td><div class="hv ${m.k === 'h' ? 'hv-main' : ''}">${v != null ? fmtN(v, m.d) : '—'}</div><div class="hd">${v != null && p != null ? deltaHTML(v, p, m.up !== false) : ''}</div></td>`; }).join('')}
        <td class="hist-act"><button class="btn-icon" onclick="openCmjModal('${t.id}')" title="Modifier">✏️</button><button class="btn-icon" onclick="deleteCmj('${t.id}')" title="Supprimer">🗑</button></td></tr>`).join('')}</tbody></table></div></div>`
    : `<div class="empty"><div class="ei">🦘</div><h3>Aucun test CMJ</h3><p>Ajoute un test chaque semaine pour suivre la progression de l'athlète.</p></div>`}`;
  if (tests.length >= 2) drawCmjTrend();
}
function drawCmjTrend() {
  const a = curAthlete(); if (!a) return;
  const tests = H.cmj.filter(t => t.athlete_id === a.id).sort((x, y) => x.test_date.localeCompare(y.test_date));
  CMJ_METRICS.forEach(m => {
    const pts = tests.map(t => ({ d: t.test_date, v: cmjVal(t, m.k) })).filter(p => p.v != null);
    trendChart('cmj-c-' + m.k, pts, m.label, m.unit, m.color, true);
  });
}

function openCmjModal(id) {
  const a = curAthlete(); if (!a) return;
  const t = id ? H.cmj.find(x => x.id === id) : null, m = t?.metrics || {};
  const inp = (key, label, val, step = 'any') => `<div class="form-group"><label class="form-label">${label}</label><input id="cm-${key}" type="number" step="${step}" class="form-control" value="${val ?? ''}"></div>`;
  openModal(`<h2>${t ? 'Modifier le test CMJ' : 'Nouveau test CMJ'}</h2>
    <p class="hint">Saisis la valeur retenue pour le test (meilleur essai ou moyenne des essais, toujours la même règle d'un test à l'autre).</p>
    <div class="form-grid">
      <div class="form-group"><label class="form-label">Date du test</label><input type="date" id="cm-date" class="form-control" value="${t?.test_date || new Date().toISOString().slice(0, 10)}"></div>
      ${inp('bw', 'Poids du corps (kg)', t?.body_weight_kg ?? a.weight_kg, '.1')}
      <div class="section-title">Mesures</div>
      ${inp('h', 'Hauteur de saut – vitesse (cm) *', m.h, '.1')}${inp('pf', 'Force maximale relative (N/kg)', m.pf, '.1')}
      ${inp('rpp', 'Puissance maximale relative (W/kg)', m.rpp, '.1')}${inp('vmax', 'Vitesse maximale (m/s)', m.vmax, '.01')}
      ${inp('dec', 'Décélération – force max relative (N/kg)', m.dec, '.1')}${inp('rfdMax', 'RFD max (N/s)', m.rfdMax, '1')}
      <div class="form-group full"><label class="form-label">Notes</label><textarea id="cm-notes" rows="2" class="form-control" style="font-family:inherit" placeholder="Fatigue, sommeil, contexte…">${esc(t?.notes)}</textarea></div>
    </div>
    <div class="modal-actions"><button class="btn btn-secondary" onclick="closeModal()">Annuler</button><button class="btn btn-primary" onclick="saveCmj('${t ? t.id : ''}')">Enregistrer</button></div>`);
}
async function saveCmj(id) {
  const a = curAthlete(); if (!a) return;
  const g = k => num($('#cm-' + k).value);
  if (!(g('h') > 0)) return toast('La hauteur de saut est requise.', true);
  const date = $('#cm-date').value; if (!date) return toast('La date est requise.', true);
  const metrics = {}; CMJ_METRICS.forEach(m => { const v = g(m.k); if (v != null) metrics[m.k] = v; });
  const row = { athlete_id: a.id, test_date: date, body_weight_kg: g('bw'), load_kg: 0, metrics, notes: $('#cm-notes').value.trim() || null };
  try {
    if (id) { const r = await run('Test CMJ', () => H.sb.from('cmj_tests').update(row).eq('id', id).select().single()); H.cmj[H.cmj.findIndex(x => x.id === id)] = r.data; }
    else { const r = await run('Test CMJ', () => H.sb.from('cmj_tests').insert(row).select().single()); H.cmj.push(r.data); }
  } catch { return; }
  closeModal(); renderSide(); renderCMJ(); toast('Test CMJ enregistré');
}
async function deleteCmj(id) {
  if (!await confirmModal('Supprimer ce test CMJ ?', 'Le test sera retiré de la liste. Il reste récupérable dans la base.')) return;
  try { await run('Suppression', () => H.sb.from('cmj_tests').update({ deleted_at: new Date().toISOString() }).eq('id', id)); } catch { return; }
  H.cmj = H.cmj.filter(t => t.id !== id); renderSide(); renderCMJ();
}
