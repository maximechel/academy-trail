/* Import Kinvent (CSV) depuis l'espace général : reconnaissance des athlètes par nom/prénom */
const IMP = { rows: [], file: '' };
const impNorm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const impKey = (f, l) => impNorm(f + ' ' + l).split(' ').filter(Boolean).sort().join(' ');
const CMJ_COLS = { // métrique -> en-tête Kinvent (normalisé)
  h: 'Hauteur de saut (Vitesse) (cm)', flight: 'Vol - Durée (ms)', pp: 'Puissance maximale – absolue (W)',
  rpp: 'Puissance maximale – relative (W/kg)', rsi: 'mRSI (JH by velocity/CT) (m/s)', v: 'Vol - Vitesse au décollage (m/s)',
  pf: 'Force maximale – relative (N/kg)', ct: 'Temps de contraction (ms)', ppL: 'Puissance maximale – absolue Gauche (W)', ppR: 'Puissance maximale – absolue Droite (W)',
};
function impParseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split('\n', 6).join('\n'); const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const out = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); out.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur.replace(/\r$/, '')); out.push(row); }
  return out;
}
const impDate = s => { const m = String(s || '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const impNum = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : null; };

function impAnalyse(text, fname) {
  const rows = impParseCSV(text);
  const hi = rows.findIndex(r => r.some(c => /^Date de la s[ée]ance$/i.test(c.trim())));
  if (hi < 0) throw new Error('Format Kinvent non reconnu (colonne « Date de la séance » introuvable).');
  const head = rows[hi].map(c => c.trim());
  const col = name => head.findIndex(h => impNorm(h) === impNorm(name));
  const iF = col('Nom'), iL = col('Nom de famille'), iD = col('Date de la séance'), iB = col('Date de naissance'), iBW = col('Poids du corps (N)');
  const mc = {}; for (const k in CMJ_COLS) mc[k] = col(CMJ_COLS[k]);
  if (mc.h < 0) throw new Error('Colonne « Hauteur de saut » introuvable : ce fichier n\'est pas un export CMJ.');
  const byKey = new Map(); // un seul test par athlète + date (meilleure hauteur)
  for (const r of rows.slice(hi + 1)) {
    const date = impDate(r[iD]); const first = (r[iF] || '').trim(), last = (r[iL] || '').trim();
    if (!date || !(first || last)) continue;
    const m = {}; for (const k in mc) { const v = mc[k] >= 0 ? impNum(r[mc[k]]) : null; if (v != null) m[k] = Math.round(v * 1000) / 1000; }
    if (m.ppL != null && m.ppR != null) { m.asym = Math.round(Math.abs(m.ppL - m.ppR) / Math.max(m.ppL, m.ppR) * 1000) / 10; }
    delete m.ppL; delete m.ppR;
    if (m.h == null) continue;
    const bwN = iBW >= 0 ? impNum(r[iBW]) : null;
    const k = impKey(first, last) + '|' + date; const prev = byKey.get(k);
    if (prev && prev.metrics.h >= m.h) continue;
    byKey.set(k, { first, last, birth: impDate(r[iB]), date, metrics: m, bw: bwN ? Math.round(bwN / 9.80665 * 10) / 10 : null });
  }
  IMP.file = fname;
  IMP.rows = [...byKey.values()].sort((a, b) => (impKey(a.first, a.last)).localeCompare(impKey(b.first, b.last)) || a.date.localeCompare(b.date)).map(x => {
    const k = impKey(x.first, x.last);
    let a = H.athletes.find(h => impKey(h.first_name, h.last_name || '') === k);
    x.athleteId = a ? a.id : ''; x.create = !a; x.skip = false;
    x.dup = !!(a && H.cmj.some(t => t.athlete_id === a.id && t.test_date === x.date));
    return x;
  });
}
function impAthleteOptions(sel) {
  return `<option value="">➕ Créer l'athlète</option>` + H.athletes.map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(fullName(a))}</option>`).join('');
}
function renderImport() {
  const R = IMP.rows;
  const nNew = R.filter(r => !r.athleteId).length, nDup = R.filter(r => r.dup).length;
  openModal(`<h2>Import Kinvent — CMJ</h2>
    <p class="hint" style="margin:0 0 .6rem">${esc(IMP.file)} · ${R.length} tests · ${nNew ? nNew + ' ligne(s) sans athlète connu · ' : ''}${nDup ? nDup + ' déjà présent(s) (ignorés) · ' : ''}une ligne par athlète et par date.</p>
    <div class="table-wrap" style="max-height:52vh;overflow:auto"><table><thead><tr><th></th><th>Kinvent</th><th>Athlète</th><th>Date</th><th>Haut. (cm)</th><th>W/kg</th></tr></thead><tbody>
    ${R.map((r, i) => `<tr style="${r.dup ? 'opacity:.5' : ''}"><td><input type="checkbox" ${r.skip || r.dup ? '' : 'checked'} ${r.dup ? 'disabled' : ''} onchange="IMP.rows[${i}].skip=!this.checked"></td>
      <td>${esc(r.first + ' ' + r.last)}</td>
      <td><select class="form-control" style="padding:.2rem" onchange="IMP.rows[${i}].athleteId=this.value">${impAthleteOptions(r.athleteId)}</select></td>
      <td>${fmtDate(r.date)}${r.dup ? ' (doublon)' : ''}</td><td>${fmtN(r.metrics.h, 1)}</td><td>${fmtN(r.metrics.rpp, 1)}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="modal-actions"><button class="btn btn-secondary" onclick="closeModal()">Annuler</button><button class="btn btn-primary" onclick="impCommit()">Importer</button></div>`);
}
async function impCommit() {
  const todo = IMP.rows.filter(r => !r.skip && !r.dup); if (!todo.length) return toast('Rien à importer.', true);
  let nt = 0, na = 0;
  try {
    for (const r of todo) {
      let id = r.athleteId;
      if (!id) {
        const k = impKey(r.first, r.last); let a = H.athletes.find(h => impKey(h.first_name, h.last_name || '') === k);
        if (!a) {
          const res = await run('Athlète', () => H.sb.from('vc_athletes').insert({ first_name: r.first || r.last, last_name: r.first ? (r.last || null) : null, birth_date: r.birth }).select().single());
          a = res.data; H.athletes.push(a); na++;
        }
        id = r.athleteId = a.id;
      }
      if (H.cmj.some(t => t.athlete_id === id && t.test_date === r.date)) continue;
      const res = await run('Test CMJ', () => H.sb.from('cmj_tests').insert({ athlete_id: id, test_date: r.date, body_weight_kg: r.bw, load_kg: 0, metrics: r.metrics, notes: 'Import Kinvent' }).select().single());
      H.cmj.push(res.data); nt++;
    }
  } catch { return; }
  H.athletes.sort((x, y) => fullName(x).localeCompare(fullName(y)));
  closeModal(); renderSide(); if (H.athleteId && H.tab === 'cmj') renderCMJ();
  toast(`${nt} test(s) CMJ importé(s)${na ? ', ' + na + ' athlète(s) créé(s)' : ''}.`);
}
function impPick(input) {
  const f = input.files[0]; input.value = ''; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => { try { impAnalyse(rd.result, f.name); renderImport(); } catch (e) { toast(e.message || 'Fichier illisible.', true); } };
  rd.readAsText(f, 'utf-8');
}
