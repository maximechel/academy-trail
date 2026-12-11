// ════════════════════════════════════════════════════
//  ONGLET CMJ — suivi longitudinal (test hebdomadaire)
// ════════════════════════════════════════════════════
const CMJ_METRICS = [
  { k: 'h', label: 'Hauteur de saut', unit: 'cm', req: true },
  { k: 'flight', label: 'Temps de vol', unit: 'ms' },
  { k: 'pp', label: 'Puissance pic', unit: 'W' },
  { k: 'rpp', label: 'Puissance relative', unit: 'W/kg' },
  { k: 'rsi', label: 'RSI modifié', unit: 'm/s' },
  { k: 'v', label: 'Vitesse de décollage', unit: 'm/s' },
  { k: 'pf', label: 'Force max relative', unit: 'N/kg' },
  { k: 'ct', label: 'Temps de contraction', unit: 'ms' },
  { k: 'asym', label: 'Asymétrie puissance G/D', unit: '%' },
];
let cmjMetric = 'h';
const cmjVal = (t, k) => (t.metrics || {})[k] ?? null;

function renderCMJ() {
  const a = curAthlete(); if (!a) return;
  const tests = H.cmj.filter(t => t.athlete_id === a.id).sort((x, y) => y.test_date.localeCompare(x.test_date));
  const def = CMJ_METRICS.find(m => m.k === cmjMetric) || CMJ_METRICS[0];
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
    ${tests.length >= 2 ? `<div class="card"><div class="card-header"><h2>Évolution</h2>
        <select class="form-control" style="width:auto;padding:.25rem .5rem" onchange="cmjMetric=this.value;drawCmjTrend()">
          ${CMJ_METRICS.map(m => `<option value="${m.k}" ${m.k === cmjMetric ? 'selected' : ''}>${m.label}</option>`).join('')}</select></div>
      <div class="chart-sm"><canvas id="cmj-trend"></canvas></div></div>`
      : (tests.length ? '<p class="hint">La courbe d\'évolution apparaîtra à partir du deuxième test.</p>' : '')}
    ${tests.length ? `<div class="card"><div class="card-header"><h2>Historique des tests</h2></div><div class="table-wrap"><table>
      <thead><tr><th>Date</th><th>Charge</th><th>Hauteur (cm)</th><th>Δ</th><th>Temps de vol (ms)</th><th>Puissance (W)</th><th>W/kg</th><th>RSI mod.</th><th></th></tr></thead>
      <tbody>${tests.map((t, i) => `<tr>
        <td>${fmtDate(t.test_date)}</td><td>${t.load_kg ? fmtN(t.load_kg, 1) + ' kg' : 'poids de corps'}</td>
        <td><strong>${fmtN(cmjVal(t, 'h'), 1)}</strong></td><td>${tests[i + 1] ? deltaHTML(cmjVal(t, 'h'), cmjVal(tests[i + 1], 'h'), true) : '—'}</td>
        <td>${fmtN(cmjVal(t, 'flight'), 0)}</td><td>${fmtN(cmjVal(t, 'pp'), 0)}</td><td>${fmtN(cmjVal(t, 'rpp'), 1)}</td><td>${fmtN(cmjVal(t, 'rsi'), 2)}</td>
        <td style="white-space:nowrap"><button class="btn-icon" onclick="openCmjModal('${t.id}')" title="Modifier">✏️</button><button class="btn-icon" onclick="deleteCmj('${t.id}')" title="Supprimer">🗑</button></td></tr>`).join('')}</tbody></table></div></div>`
    : `<div class="empty"><div class="ei">🦘</div><h3>Aucun test CMJ</h3><p>Ajoute un test chaque semaine pour suivre la progression de l'athlète.</p></div>`}`;
  if (tests.length >= 2) drawCmjTrend();
}
function drawCmjTrend() {
  const a = curAthlete(); if (!a) return;
  const def = CMJ_METRICS.find(m => m.k === cmjMetric) || CMJ_METRICS[0];
  const tests = H.cmj.filter(t => t.athlete_id === a.id).sort((x, y) => x.test_date.localeCompare(y.test_date));
  const pts = tests.map(t => ({ d: t.test_date, v: cmjVal(t, def.k) })).filter(p => p.v != null);
  trendChart('cmj-trend', pts, def.label, def.unit, '#0ea5e9', true);
}

function openCmjModal(id) {
  const a = curAthlete(); if (!a) return;
  const t = id ? H.cmj.find(x => x.id === id) : null, m = t?.metrics || {};
  const inp = (key, label, val, step = 'any') => `<div class="form-group"><label class="form-label">${label}</label><input id="cm-${key}" type="number" step="${step}" class="form-control" value="${val ?? ''}"></div>`;
  openModal(`<h2>${t ? 'Modifier le test CMJ' : 'Nouveau test CMJ'}</h2>
    <p class="hint">Saisis la valeur retenue pour le test (meilleur essai ou moyenne des essais, toujours la même règle d'un test à l'autre).</p>
    <div class="form-grid">
      <div class="form-group"><label class="form-label">Date du test</label><input type="date" id="cm-date" class="form-control" value="${t?.test_date || new Date().toISOString().slice(0, 10)}"></div>
      ${inp('bw', 'Poids de corps (kg)', t?.body_weight_kg ?? a.weight_kg, '.1')}
      ${inp('load', 'Charge additionnelle (kg, 0 = poids de corps)', t?.load_kg ?? 0, '.5')}
      <div></div>
      <div class="section-title">Mesures</div>
      ${inp('h', 'Hauteur de saut (cm) *', m.h, '.1')}${inp('flight', 'Temps de vol (ms)', m.flight, '1')}
      ${inp('pp', 'Puissance pic (W)', m.pp, '1')}${inp('rpp', 'Puissance relative (W/kg)', m.rpp, '.1')}
      ${inp('rsi', 'RSI modifié (m/s)', m.rsi, '.01')}${inp('v', 'Vitesse de décollage (m/s)', m.v, '.01')}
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
  const row = { athlete_id: a.id, test_date: date, body_weight_kg: g('bw'), load_kg: g('load') || 0, metrics, notes: $('#cm-notes').value.trim() || null };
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
