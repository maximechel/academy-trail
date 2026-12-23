// ════════════════════════════════════════════════════
//  CŒUR : connexion, athlètes communs, routage, utilitaires
// ════════════════════════════════════════════════════
const SB_URL = 'https://mqibmkulgrrofvodxyia.supabase.co';
const SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1xaWJta3VsZ3Jyb2Z2b2R4eWlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEwMDI3ODMsImV4cCI6MjA5NjU3ODc4M30.Zf6akkIXtvmSOcGwrl471XplO8jDhOq8InxQh_wHOYY';
const VC_APP_URL = 'https://maximechel.github.io/vc-ascensionnelle/';
const TABS = ['lactate', 'vc', 'force', 'cmj'];

const H = { theme: 'studio', sb: null, user: null, athletes: [], lactate: [], force: [], cmj: [], vc: [], athleteId: null, tab: 'lactate', charts: {} };

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtDate = d => { if (!d) return '—'; const dt = new Date(d + 'T12:00:00'); return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' }); };
const fmtDateShort = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
const round1 = v => Math.round(v * 10) / 10;
const num = v => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : null; };
const fmtN = (v, d = 1) => v == null || !isFinite(v) ? '—' : (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: d });
const fullName = a => [a.first_name, a.last_name].filter(Boolean).join(' ');
const ageOf = dob => {
  if (!dob) return null; const d = new Date(dob); if (isNaN(d)) return null;
  const t = new Date(); let a = t.getFullYear() - d.getFullYear(); const m = t.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && t.getDate() < d.getDate())) a--; return a;
};
const curAthlete = () => H.athletes.find(a => a.id === H.athleteId) || null;

// ── Statut / messages ───────────────────────────────
function setSync(state) {
  const el = $('#save-status'); if (!el) return;
  if (state === 'saving') { el.innerHTML = '<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#94a3b8;animation:pulse 1s infinite"></span> Sauvegarde…'; el.style.color = 'rgba(255,255,255,.55)'; }
  else if (state === 'ok') { el.innerHTML = '✓ Enregistré dans le cloud'; el.style.color = '#4ade80'; clearTimeout(setSync.h); setSync.h = setTimeout(() => el.innerHTML = '', 3000); }
  else if (state === 'err') { el.innerHTML = '⚠ Échec de la sauvegarde'; el.style.color = '#f87171'; }
  else el.innerHTML = '';
}
function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.className = 'toast', err ? 6000 : 2600);
}
async function run(label, fn) {
  setSync('saving');
  try {
    const r = await fn();
    if (r?.error) throw r.error;
    setSync('ok');
    return r;
  } catch (e) {
    console.error(e); setSync('err');
    toast(`${label} : échec (${e.message || e}). Rien n'a été perdu à l'écran, réessaie.`, true);
    throw e;
  }
}
function openModal(html, wide = true) {
  $('#modal-root').innerHTML = `<div class="overlay" onclick="if(event.target===this)closeModal()"><div class="modal ${wide ? 'wide' : ''}">${html}</div></div>`;
  const f = $('#modal-root input, #modal-root select'); if (f) setTimeout(() => f.focus(), 60);
}
function closeModal() { $('#modal-root').innerHTML = ''; }
function confirmModal(title, text, okLabel = 'Supprimer') {
  return new Promise(res => {
    openModal(`<h2>${esc(title)}</h2><p class="hint" style="margin:0">${esc(text)}</p>
      <div class="modal-actions"><button class="btn btn-secondary" id="cm-no">Annuler</button><button class="btn btn-danger" id="cm-ok">${esc(okLabel)}</button></div>`, false);
    $('#cm-no').onclick = () => { closeModal(); res(false); };
    $('#cm-ok').onclick = () => { closeModal(); res(true); };
  });
}

// ── Graphiques de suivi longitudinal (réutilisés par Force, CMJ, VC) ──
function destroyChart(id) { if (H.charts[id]) { H.charts[id].destroy(); delete H.charts[id]; } }
function destroyAllCharts() { Object.keys(H.charts).forEach(destroyChart); }
// pts : [{d:'YYYY-MM-DD', v:number}] trié par date croissante
function trendChart(canvasId, pts, label, unit, color = '#2563eb', baseline = true) {
  const el = document.getElementById(canvasId); if (!el) return;
  destroyChart(canvasId);
  const labels = pts.map(p => fmtDateShort(p.d));
  const many = pts.length > 14;
  const ds = [{
    label: `${label}${unit ? ' (' + unit + ')' : ''}`, data: pts.map(p => p.v), borderColor: color, backgroundColor: 'transparent',
    fill: false, tension: .3, borderWidth: 2, pointRadius: many ? 0 : 3, pointHoverRadius: 5, pointBackgroundColor: color, pointBorderWidth: 0,
  }];
  if (baseline && pts.length > 2) {
    ds.push({
      label: 'Moyenne des 4 tests précédents', borderColor: color + '66', borderDash: [4, 4], borderWidth: 1, pointRadius: 0, fill: false, tension: 0,
      data: pts.map((_, i) => { if (i === 0) return null; const prev = pts.slice(Math.max(0, i - 4), i).map(p => p.v); return prev.reduce((a, b) => a + b, 0) / prev.length; }),
    });
  }
  H.charts[canvasId] = new Chart(el, {
    type: 'line', data: { labels, datasets: ds },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false }, tooltip: { padding: 8, displayColors: false } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { maxTicksLimit: 5, maxRotation: 0, font: { size: 10 }, color: '#94a3b8' } },
        y: { grace: '12%', grid: { color: chartGrid() }, border: { display: false }, ticks: { maxTicksLimit: 4, font: { size: 10 }, color: '#94a3b8' } },
      },
    },
  });
}
function deltaHTML(cur, ref, goodWhenUp = true, suffix = '%') {
  if (cur == null || ref == null || !ref) return '<span class="delta-flat">—</span>';
  const d = (cur - ref) / Math.abs(ref) * 100;
  if (Math.abs(d) < 0.5) return `<span class="delta-flat">= stable</span>`;
  const up = d > 0, good = up === goodWhenUp;
  return `<span class="${good ? 'delta-up' : 'delta-down'}">${up ? '▲' : '▼'} ${fmtN(Math.abs(d), 1)}${suffix}</span>`;
}

// ── Authentification ────────────────────────────────
// Thème graphiques : sombre à l'écran, clair pour les PDF (voir offscreenChartPNG)
const CHART_DARK = { color: 'rgba(255,255,255,.65)', borderColor: 'rgba(255,255,255,.08)' };
const CHART_LIGHT = { color: '#666666', borderColor: 'rgba(0,0,0,.1)' };          // PDF
const CHART_STUDIO = { color: '#48527F', borderColor: 'rgba(30,45,110,.08)' };       // écran, thème clair
function setChartTheme(t) { Chart.defaults.color = t.color; Chart.defaults.borderColor = t.borderColor; }
const currentChartTheme = () => (H.theme === 'night' ? CHART_DARK : CHART_STUDIO);
const chartGrid = () => (H.theme === 'night' ? 'rgba(255,255,255,.08)' : 'rgba(30,45,110,.08)');
// Thème : « studio » (clair, par défaut) ou « night » (marine)
function applyTheme(name) {
  H.theme = name === 'night' ? 'night' : 'studio';
  try { localStorage.setItem('academy_theme', H.theme); } catch {}
  const n = document.getElementById('theme-night'), s = document.getElementById('theme-studio');
  if (n) n.disabled = H.theme !== 'night'; if (s) s.disabled = H.theme === 'night';
  if (window.Chart) setChartTheme(currentChartTheme());
}

async function boot() {
  applyTheme(localStorage.getItem('academy_theme') || 'studio');
  H.sb = window.supabase.createClient(SB_URL, SB_KEY);
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault(); $('#login-error').textContent = '';
    const { data, error } = await H.sb.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-pass').value });
    if (error) { $('#login-error').textContent = 'E-mail ou mot de passe incorrect.'; return; }
    start(data.user);
  });
  $('#athlete-search').addEventListener('input', renderSide);
  $('#menu-btn').addEventListener('click', () => $('#side').classList.toggle('open'));
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b && H.athleteId) go(`#/a/${H.athleteId}/${b.dataset.tab}`); });
  window.addEventListener('hashchange', route);
  const { data } = await H.sb.auth.getSession();
  if (data.session) return start(data.session.user);
  $('#login').hidden = false;
}
async function logout() { await H.sb.auth.signOut(); location.reload(); }
async function start(user) {
  H.user = user; $('#login').hidden = true; $('#app').hidden = false;
  await loadAll(); route();
}

// ── Chargement des données ──────────────────────────
async function loadAll() {
  setSync('saving');
  const q = t => H.sb.from(t).select('*').is('deleted_at', null);
  const [a, l, f, c, v] = await Promise.all([
    q('vc_athletes').order('first_name'),
    q('lactate_tests'), q('force_tests'), q('cmj_tests'), q('vc_tests'),
  ]);
  const err = [a, l, f, c, v].find(r => r.error);
  if (err) { setSync('err'); toast('Impossible de charger les données : ' + err.error.message, true); return; }
  H.athletes = a.data;
  H.lactate = l.data.map(rowToLac);
  H.force = f.data; H.cmj = c.data; H.vc = v.data;
  setSync('ok');
  loadSettings();
}

// ── Routage ─────────────────────────────────────────
const go = h => { if (location.hash === h) route(); else location.hash = h; };
function route() {
  const [, k, id, tab] = location.hash.split('/');
  destroyAllCharts(); $('#side').classList.remove('open');
  $('#settings-page').style.display = 'none';
  if (k === 'settings') {
    H.athleteId = null; $('#athlete-page').style.display = 'none'; $('#welcome').style.display = 'none';
    $('#settings-page').style.display = 'block'; renderSettings();
  } else if (k === 'a' && id && H.athletes.some(a => a.id === id)) {
    H.athleteId = id; H.tab = TABS.includes(tab) ? tab : 'lactate';
    $('#welcome').style.display = 'none'; $('#athlete-page').style.display = 'block';
    renderAthleteHeader(); renderTab();
  } else {
    H.athleteId = null; $('#athlete-page').style.display = 'none'; $('#welcome').style.display = 'block'; renderBulk();
  }
  renderSide();
}
function renderTab() {
  $('#tabs').querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === H.tab));
  TABS.forEach(t => $('#panel-' + t).style.display = t === H.tab ? 'block' : 'none');
  if (H.tab === 'lactate') lacOpenAthlete();
  else if (H.tab === 'vc') renderVC();
  else if (H.tab === 'force') renderForce();
  else if (H.tab === 'cmj') renderCMJ();
}

// ── Liste d'athlètes ────────────────────────────────
function countTests(id) {
  return H.lactate.filter(t => t.athlete_id === id).length + H.vc.filter(t => t.athlete_id === id).length
    + H.force.filter(t => t.athlete_id === id).length + H.cmj.filter(t => t.athlete_id === id).length;
}
function renderSide() {
  const q = ($('#athlete-search').value || '').toLowerCase();
  const list = H.athletes.filter(a => fullName(a).toLowerCase().includes(q));
  $('#athlete-list').innerHTML = list.length ? list.map(a => `
    <button class="side-item ${a.id === H.athleteId ? 'active' : ''}" onclick="go('#/a/${a.id}/${H.tab}')">
      <span>${esc(fullName(a))}</span></button>`).join('')
    : `<p class="hint" style="padding:.4rem .5rem">${H.athletes.length ? 'Aucun résultat.' : 'Aucun athlète pour le moment.'}</p>`;
}
function renderAthleteHeader() {
  const a = curAthlete(); if (!a) return;
  $('#ath-name').textContent = fullName(a);
  const age = ageOf(a.birth_date);
  $('#ath-sub').textContent = [age ? age + ' ans' : null, a.weight_kg ? a.weight_kg + ' kg' : null, a.height_cm ? a.height_cm + ' cm' : null, a.sex === 'F' ? 'Femme' : 'Homme'].filter(Boolean).join(' · ');
}

// ── Athlètes : création / modification / suppression ──
function openAthleteModal(id) {
  const a = id ? H.athletes.find(x => x.id === id) : null;
  openModal(`<h2>${a ? "Modifier l'athlète" : 'Nouvel athlète'}</h2>
    <div class="form-grid">
      <div class="form-group"><label class="form-label">Prénom *</label><input id="a-first" class="form-control" value="${esc(a?.first_name)}"></div>
      <div class="form-group"><label class="form-label">Nom</label><input id="a-last" class="form-control" value="${esc(a?.last_name)}"></div>
      <div class="form-group"><label class="form-label">Date de naissance</label><input type="date" id="a-birth" class="form-control" value="${esc(a?.birth_date)}"></div>
      <div class="form-group"><label class="form-label">Sexe</label><select id="a-sex" class="form-control"><option value="H">Homme</option><option value="F" ${a?.sex === 'F' ? 'selected' : ''}>Femme</option></select></div>
      <div class="form-group"><label class="form-label">Poids (kg)</label><input type="number" step=".1" id="a-weight" class="form-control" value="${a?.weight_kg ?? ''}"></div>
      <div class="form-group"><label class="form-label">Taille (cm)</label><input type="number" id="a-height" class="form-control" value="${a?.height_cm ?? ''}"></div>
      <div class="form-group full"><label class="form-label">Notes</label><textarea id="a-notes" rows="2" class="form-control" style="font-family:inherit">${esc(a?.notes)}</textarea></div>
    </div>
    <div class="modal-actions"><button class="btn btn-secondary" onclick="closeModal()">Annuler</button><button class="btn btn-primary" onclick="saveAthlete('${a ? a.id : ''}')">${a ? 'Enregistrer' : 'Créer'}</button></div>`);
}
async function saveAthlete(id) {
  const first = $('#a-first').value.trim(); if (!first) return toast('Le prénom est requis.', true);
  const row = {
    first_name: first, last_name: $('#a-last').value.trim() || null, birth_date: $('#a-birth').value || null, sex: $('#a-sex').value,
    weight_kg: num($('#a-weight').value), height_cm: num($('#a-height').value), notes: $('#a-notes').value.trim() || null,
  };
  try {
    if (id) {
      const r = await run('Athlète', () => H.sb.from('vc_athletes').update(row).eq('id', id).select().single());
      Object.assign(H.athletes.find(x => x.id === id), r.data);
    } else {
      const r = await run('Athlète', () => H.sb.from('vc_athletes').insert(row).select().single());
      H.athletes.push(r.data); H.athletes.sort((x, y) => fullName(x).localeCompare(fullName(y)));
      closeModal(); return go(`#/a/${r.data.id}/${H.tab}`);
    }
    closeModal(); renderSide(); renderAthleteHeader(); if (H.tab === 'force' || H.tab === 'cmj') renderTab();
  } catch { /* message déjà affiché */ }
}
async function deleteAthlete(id) {
  const a = H.athletes.find(x => x.id === id); if (!a) return;
  if (!await confirmModal('Supprimer cet athlète ?', `${fullName(a)} et tous ses tests (lactate, vitesse ascensionnelle, force, CMJ) seront retirés de la liste. Les données restent récupérables dans la base.`)) return;
  const now = new Date().toISOString();
  try {
    for (const t of ['lactate_tests', 'force_tests', 'cmj_tests', 'vc_tests'])
      await run('Suppression', () => H.sb.from(t).update({ deleted_at: now }).eq('athlete_id', id));
    await run('Suppression', () => H.sb.from('vc_athletes').update({ deleted_at: now }).eq('id', id));
  } catch { return; }
  H.athletes = H.athletes.filter(x => x.id !== id);
  ['lactate', 'force', 'cmj', 'vc'].forEach(k => { H[k] = H[k].filter(t => t.athlete_id !== id); });
  go('#/');
}

// ── Logos (PDF Lactate) ─────────────────────────────
// Les logos sont gardés dans le navigateur, comme dans Lactate Pro.
// ── Export complet ──────────────────────────────────
function exportAll() {
  const blob = new Blob([JSON.stringify({
    app: 'ruthene-hub', version: 1, exported_at: new Date().toISOString(),
    athletes: H.athletes, lactate_tests: H.lactate.map(lacToRow), force_tests: H.force, cmj_tests: H.cmj, vc_tests: H.vc,
  }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `Ruthene-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  toast('Sauvegarde téléchargée');
}
