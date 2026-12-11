// ════════════════════════════════════════════════════
//  ONGLET LACTATE — liaison avec les athlètes communs + persistance Supabase
//  (formulaire, calculs, graphiques et PDF : js/lactate-port.js, repris de Lactate Pro)
// ════════════════════════════════════════════════════
let curClientId = null;      // athlète courant (adaptateur pour le code porté)
let curTestId = null;
let formPaliers = [];
let formResultats = null;
let chLactate = null;
let chFC = null;
let logo = null, logo2 = null;
const LOGO_KEY = 'lactatepro_logo', LOGO2_KEY = 'lactatepro_logo_footer';

const unite = m => m === 'Tapis roulant' ? 'km/h' : 'W';
const modalBadge = m => ({ 'Tapis roulant': 'b-blue', 'Vélo / Ergocycle': 'b-green', 'Rameur': 'b-orange', 'SkiErg': 'b-purple' }[m] || 'b-blue');
const getClientAge = c => c.dateNaissance ? ageOf(c.dateNaissance) : null;

// ── Adaptateurs base <-> forme historique de Lactate Pro ──
function rowToLac(r) {
  return { id: r.id, athlete_id: r.athlete_id, date: r.test_date, modalite: r.modalite, fcMax: r.fc_max, paliers: r.paliers || [], resultats: r.resultats || null, notes: r.notes };
}
function lacToRow(t) {
  return { id: t.id, athlete_id: t.athlete_id, test_date: t.date, modalite: t.modalite, fc_max: t.fcMax || null, paliers: t.paliers, resultats: t.resultats, notes: t.notes || null };
}
function lacClient() {
  const a = H.athletes.find(x => x.id === curClientId); if (!a) return null;
  return { id: a.id, nom: fullName(a), dateNaissance: a.birth_date, sexe: a.sex === 'F' ? 'F' : 'H', poids: a.weight_kg, taille: a.height_cm, tests: H.lactate.filter(t => t.athlete_id === a.id) };
}
async function persistLacTest(t, isNew) {
  const row = lacToRow(t); delete row.id;
  if (isNew) {
    const r = await run('Test lactate', () => H.sb.from('lactate_tests').insert(row).select().single());
    t.id = r.data.id; H.lactate.push(t);
  } else {
    await run('Test lactate', () => H.sb.from('lactate_tests').update(row).eq('id', t.id));
  }
}

// ── Vues (une seule zone dans l'onglet) ──
function showView(v) {
  const map = { tests: 'lac-list', clients: 'lac-list', form: 'v-form', results: 'v-results' };
  ['lac-list', 'v-form', 'v-results'].forEach(id => { $('#' + id).style.display = id === map[v] ? 'block' : 'none'; });
  window.scrollTo(0, 0);
}
function setBreadcrumb() { /* fil d'Ariane remplacé par la fiche athlète */ }
function nav(v) { showView(v); if (v === 'tests' || v === 'clients') renderTests(); }
function lacOpenAthlete() { curClientId = H.athleteId; showView('tests'); renderTests(); }

// ── Liste des tests + évolution des seuils ──
function renderTests() {
  const cl = lacClient(); if (!cl) return;
  const sum = [
    getClientAge(cl) ? `<div class="stat-chip" style="border-left-color:var(--blue)"><div class="sc-label">Âge</div><div class="sc-val">${getClientAge(cl)}<span class="sc-unit">ans</span></div></div>` : '',
    cl.poids ? `<div class="stat-chip" style="border-left-color:var(--sky)"><div class="sc-label">Poids</div><div class="sc-val">${cl.poids}<span class="sc-unit">kg</span></div></div>` : '',
    cl.taille ? `<div class="stat-chip" style="border-left-color:var(--navy)"><div class="sc-label">Taille</div><div class="sc-val">${cl.taille}<span class="sc-unit">cm</span></div></div>` : '',
  ].join('');
  $('#client-summary').innerHTML = sum ? `<div class="stat-grid">${sum}</div>` : '';

  const tests = cl.tests.slice().sort((a, b) => b.date.localeCompare(a.date));
  const el = $('#tests-list');
  if (!tests.length) {
    el.innerHTML = `<div class="empty"><div class="ei">📊</div><h3>Aucun test lactate</h3><p>Crée le premier test d'effort pour cet athlète.</p></div>`;
  } else {
    el.innerHTML = tests.map(t => {
      const r = t.resultats, u = unite(t.modalite);
      return `<div class="test-card"><div>
        <div class="test-date">${fmtDate(t.date)}</div>
        <div class="test-meta"><span class="badge ${modalBadge(t.modalite)}">${esc(t.modalite)}</span>
          ${r ? `<span>LT1 : <strong>${r.lt1.valeur} ${u}</strong> / <strong>${r.lt1.fc} bpm</strong></span>
                 <span>LT2 : <strong>${r.lt2.valeur} ${u}</strong> / <strong>${r.lt2.fc} bpm</strong></span>`
        : '<span style="color:var(--muted)">— zones non calculées</span>'}</div></div>
        <div class="actions">
          <button class="btn btn-secondary btn-sm" onclick="viewTest('${t.id}')">📊 Voir</button>
          <button class="btn btn-secondary btn-sm" onclick="openEditTest('${t.id}')" title="Modifier le test">✏️</button>
          <button class="btn btn-danger btn-sm" onclick="deleteTest('${t.id}')">🗑</button>
        </div></div>`;
    }).join('');
  }
  // évolution LT1 / LT2 (tests de même modalité que le plus récent)
  const done = tests.filter(t => t.resultats);
  const card = $('#lac-hist-card');
  destroyChart('lac-hist');
  if (done.length >= 2) {
    const mod = done[0].modalite, serie = done.filter(t => t.modalite === mod).reverse();
    if (serie.length >= 2) {
      card.style.display = 'block';
      H.charts['lac-hist'] = new Chart($('#lac-hist'), {
        type: 'line',
        data: { labels: serie.map(t => fmtDateShort(t.date)), datasets: [
          { label: `LT1 (${unite(mod)})`, data: serie.map(t => t.resultats.lt1.valeur), borderColor: '#22c55e', backgroundColor: '#22c55e22', tension: .25, borderWidth: 2.5, pointRadius: 5, pointBackgroundColor: '#fff', pointBorderWidth: 2 },
          { label: `LT2 (${unite(mod)})`, data: serie.map(t => t.resultats.lt2.valeur), borderColor: '#ef4444', backgroundColor: '#ef444422', tension: .25, borderWidth: 2.5, pointRadius: 5, pointBackgroundColor: '#fff', pointBorderWidth: 2 },
        ] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } }, scales: { x: { grid: { display: false } }, y: { grid: { color: 'rgba(255,255,255,.08)' } } } },
      });
      return;
    }
  }
  card.style.display = 'none';
}

// ── Création / édition / suppression ──
function openNewTest() {
  curTestId = null;
  formPaliers = defaultPaliers(); formResultats = null;
  $('#f-date').value = new Date().toISOString().slice(0, 10);
  $('#f-modalite').value = 'Tapis roulant'; $('#f-fcmax').value = ''; $('#f-fc-raw').value = ''; $('#fc-status').textContent = '';
  $('#zones-preview').style.display = 'none';
  $('#v-form').querySelector('h1').textContent = '📋 Nouveau test';
  onModalChange(); renderPaliersForm(); showView('form');
}
function openEditTest(id) {
  const t = H.lactate.find(x => x.id === id); if (!t) return;
  curTestId = id;
  formPaliers = t.paliers ? JSON.parse(JSON.stringify(t.paliers)) : defaultPaliers();
  formResultats = t.resultats || null;
  $('#f-date').value = t.date || new Date().toISOString().slice(0, 10);
  $('#f-modalite').value = t.modalite || 'Tapis roulant'; $('#f-fcmax').value = t.fcMax || '';
  $('#f-fc-raw').value = ''; $('#fc-status').textContent = '';
  $('#zones-preview').style.display = formResultats ? 'block' : 'none';
  if (formResultats) $('#zones-preview').innerHTML = buildZonesHTML(formResultats, unite(t.modalite));
  onModalChange(); renderPaliersForm();
  $('#v-form').querySelector('h1').textContent = '✏️ Modifier le test';
  showView('form');
}
async function deleteTest(id) {
  if (!await confirmModal('Supprimer ce test ?', 'Le test sera retiré de la liste. Il reste récupérable dans la base.')) return;
  try { await run('Suppression', () => H.sb.from('lactate_tests').update({ deleted_at: new Date().toISOString() }).eq('id', id)); } catch { return; }
  H.lactate = H.lactate.filter(t => t.id !== id); renderTests(); renderSide();
}
async function viewTest(id) {
  const t = H.lactate.find(x => x.id === id); if (!t) return;
  curTestId = id;
  // Recalcul automatique avec l'algorithme actuel (met à jour les anciens tests)
  if (t.paliers && t.fcMax) {
    const valid = t.paliers.filter(p => p.valeur !== null && p.lactate !== null && p.fc !== null);
    if (valid.length >= 4) {
      const fresh = computeZones(valid, t.fcMax);
      if (fresh && JSON.stringify(fresh) !== JSON.stringify(t.resultats)) { t.resultats = fresh; try { await persistLacTest(t, false); } catch {} }
    }
  }
  renderResultsView(t);
}
async function saveTest() {
  syncFormPaliers();
  const date = $('#f-date').value; if (!date) return toast('La date du test est requise.', true);
  const test = {
    id: curTestId, athlete_id: curClientId, date, modalite: $('#f-modalite').value,
    fcMax: parseInt($('#f-fcmax').value) || 0,
    paliers: formPaliers.filter(p => p.valeur !== null || p.rang === 0),
    resultats: formResultats,
  };
  try {
    if (curTestId) {
      const idx = H.lactate.findIndex(t => t.id === curTestId);
      test.notes = H.lactate[idx]?.notes; H.lactate[idx] = test;
      await persistLacTest(test, false);
    } else {
      await persistLacTest(test, true); curTestId = test.id;
    }
  } catch { return; }
  renderSide();
  if (test.resultats) renderResultsView(test); else nav('tests');
}

// ── Logos pour le PDF ──
document.addEventListener('DOMContentLoaded', () => {
  logo = localStorage.getItem(LOGO_KEY) || null; logo2 = localStorage.getItem(LOGO2_KEY) || null;
  applyLogo();
  if (logo2) $('#btn-logo2').textContent = '✅ Logo signature';
  $('#logo-file').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return; const r = new FileReader();
    r.onload = ev => { logo = ev.target.result; localStorage.setItem(LOGO_KEY, logo); applyLogo(); }; r.readAsDataURL(f);
  });
  $('#logo2-file').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return; const r = new FileReader();
    r.onload = ev => { logo2 = ev.target.result; localStorage.setItem(LOGO2_KEY, logo2); $('#btn-logo2').textContent = '✅ Logo signature'; }; r.readAsDataURL(f);
  });
  $('#import-lactate').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { await importLactateJSON(f); } catch (err) { toast(err.message || 'Fichier invalide.', true); }
  });
});
function applyLogo() {
  const img = $('#logo-img'), icon = $('#logo-icon');
  if (logo) { img.src = logo; img.style.display = 'block'; icon.style.display = 'none'; } else { img.style.display = 'none'; icon.style.display = 'block'; }
}

// ── Import d'une sauvegarde Lactate Pro (.json : { clients: [...] }) ──
async function importLactateJSON(file) {
  const j = JSON.parse(await file.text());
  if (!j || !Array.isArray(j.clients)) throw new Error("Ce fichier n'est pas une sauvegarde Lactate Pro.");
  const nTests = j.clients.reduce((s, c) => s + (c.tests || []).length, 0);
  if (!await confirmModal('Importer la sauvegarde Lactate Pro ?', `${j.clients.length} athlète(s) et ${nTests} test(s). Les athlètes déjà présents (même nom) sont réutilisés et les tests déjà présents (même date et modalité) sont ignorés.`, 'Importer')) return;
  let added = 0, created = 0;
  for (const c of j.clients) {
    const nom = String(c.nom || '').trim(); if (!nom) continue;
    let a = H.athletes.find(x => fullName(x).toLowerCase() === nom.toLowerCase());
    if (!a) {
      const parts = nom.split(/\s+/);
      const r = await run('Import', () => H.sb.from('vc_athletes').insert({
        first_name: parts[0], last_name: parts.slice(1).join(' ') || null, birth_date: c.dateNaissance || null,
        sex: c.sexe === 'F' ? 'F' : 'H', weight_kg: c.poids || null, height_cm: c.taille || null,
      }).select().single());
      a = r.data; H.athletes.push(a); created++;
    }
    for (const t of (c.tests || [])) {
      if (H.lactate.some(x => x.athlete_id === a.id && x.date === t.date && x.modalite === t.modalite)) continue;
      const test = { athlete_id: a.id, date: t.date, modalite: t.modalite || 'Tapis roulant', fcMax: t.fcMax || 0, paliers: t.paliers || [], resultats: t.resultats || null };
      await persistLacTest(test, true); added++;
    }
  }
  H.athletes.sort((x, y) => fullName(x).localeCompare(fullName(y)));
  renderSide(); route();
  toast(`Import terminé : ${created} athlète(s) créé(s), ${added} test(s) ajouté(s).`);
}
