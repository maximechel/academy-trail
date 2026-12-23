// ════════════════════════════════════════════════════
//  EXPORT EN LOT — comptes rendus lactate (accueil)
//  Un PDF par athlète (dernier test avec résultats), regroupés dans un ZIP.
// ════════════════════════════════════════════════════
const BULK = { sel: new Set(), init: false };

function bulkLatest(athleteId) {
  return H.lactate.filter(t => t.athlete_id === athleteId && t.resultats)
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}
function bulkAthletes() { return H.athletes.filter(a => bulkLatest(a.id)); }

function renderBulk() {
  const el = $('#bulk-card'); if (!el) return;
  const list = bulkAthletes();
  if (!BULK.init) { list.forEach(a => BULK.sel.add(a.id)); BULK.init = true; }
  BULK.sel = new Set([...BULK.sel].filter(id => list.some(a => a.id === id)));
  if (!list.length) { el.innerHTML = '<div class="hint">Aucun test lactate calculé pour le moment.</div>'; return; }
  const n = BULK.sel.size;
  el.innerHTML = `
    <div class="card-header"><h2>Comptes rendus lactate en lot</h2></div>
    <p class="hint" style="margin-bottom:.75rem">Un PDF par athlète (son test le plus récent), regroupés dans un fichier ZIP.</p>
    <div class="page-actions" style="margin-bottom:.75rem;flex-wrap:wrap">
      <button class="btn btn-secondary btn-sm" onclick="bulkAll(true)">Tout cocher</button>
      <button class="btn btn-secondary btn-sm" onclick="bulkAll(false)">Tout décocher</button>
      <button class="btn btn-primary btn-sm" id="bulk-go" onclick="bulkExport(false)" ${n ? '' : 'disabled'}>📄 Exporter la sélection (${n})</button>
      <button class="btn btn-secondary btn-sm" onclick="bulkExport(true)">📦 Tout exporter (${list.length})</button>
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:.35rem .9rem">
      ${list.map(a => { const t = bulkLatest(a.id); return `
        <label style="display:flex;align-items:center;gap:.5rem;cursor:pointer;padding:.3rem 0">
          <input type="checkbox" ${BULK.sel.has(a.id) ? 'checked' : ''} onchange="bulkToggle('${a.id}',this.checked)">
          <span>${esc(fullName(a))}</span>
          <span class="hint" style="margin-left:auto">${fmtDateShort(t.date)}</span>
        </label>`; }).join('')}
    </div>`;
}
function bulkToggle(id, on) { on ? BULK.sel.add(id) : BULK.sel.delete(id); renderBulk(); }
function bulkAll(on) { BULK.sel = new Set(on ? bulkAthletes().map(a => a.id) : []); renderBulk(); }

async function bulkExport(all) {
  const ids = all ? bulkAthletes().map(a => a.id) : [...BULK.sel];
  if (!ids.length) return toast('Coche au moins un athlète.', true);
  if (typeof JSZip === 'undefined') return toast('Module ZIP indisponible (connexion ?).', true);
  const zip = new JSZip(), names = new Set(), failed = [];
  const msg = $('#loading-msg');
  $('#loading').style.display = 'flex';
  await new Promise(r => setTimeout(r, 200));
  try {
    for (let i = 0; i < ids.length; i++) {
      const a = H.athletes.find(x => x.id === ids[i]);
      const test = JSON.parse(JSON.stringify(bulkLatest(ids[i])));
      msg.textContent = `Génération des PDF… ${i + 1} / ${ids.length} (${fullName(a)})`;
      await new Promise(r => setTimeout(r, 30));
      try {
        // même recalcul que l'ouverture d'un test (algorithme actuel), sans sauvegarde
        if (test.paliers && test.fcMax) {
          const valid = test.paliers.filter(p => p.valeur !== null && p.lactate !== null && p.fc !== null);
          if (valid.length >= 4) { const fresh = computeZones(valid, test.fcMax); if (fresh) test.resultats = fresh; }
        }
        const cl = { id: a.id, nom: fullName(a), dateNaissance: a.birth_date, sexe: a.sex === 'F' ? 'F' : 'H', poids: a.weight_kg, taille: a.height_cm, tests: [test] };
        const out = await buildPDF(cl, test, { blob: true });
        let fn = out.filename, k = 2;
        while (names.has(fn)) fn = out.filename.replace(/\.pdf$/, `_${k++}.pdf`);
        names.add(fn); zip.file(fn, out.blob);
      } catch (e) { console.error(e); failed.push(fullName(a)); }
    }
    if (!names.size) return toast('Aucun PDF généré.', true);
    msg.textContent = 'Création du fichier ZIP…';
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = `Comptes_rendus_lactate_${new Date().toISOString().slice(0, 10)}.zip`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(`${names.size} compte(s) rendu(s) exporté(s)` + (failed.length ? ` — échec : ${failed.join(', ')}` : '') + '.', !!failed.length);
  } finally {
    $('#loading').style.display = 'none'; msg.textContent = 'Génération du PDF en cours…';
  }
}
