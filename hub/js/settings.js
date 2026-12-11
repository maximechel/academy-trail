// ════════════════════════════════════════════════════
//  RÉGLAGES — identité visuelle (icône + logo principal)
//  Stockés dans Supabase (table hub_settings) et mis en cache dans le navigateur
//  pour l'écran de connexion et les PDF.
// ════════════════════════════════════════════════════
const ICON_KEY = 'academy_icon';

// Réduit une image (PNG transparent conservé) pour garder des fichiers légers
function readImage(file, maxPx) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) return reject(new Error('Choisis un fichier image (PNG, JPG ou SVG).'));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Image illisible.'));
      img.onload = () => {
        const k = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL('image/png'));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

// Applique icône et logo partout (barre du haut, connexion, PDF)
function applyBranding() {
  const icon = localStorage.getItem(ICON_KEY) || null;
  const img = $('#logo-img'), mark = $('#logo-icon');
  if (img && mark) {
    if (icon) { img.src = icon; img.style.display = 'block'; mark.style.display = 'none'; }
    else { img.style.display = 'none'; mark.style.display = 'block'; }
  }
  const lm = document.querySelector('.login-card .brand-mark'), lw = $('#login-icon');
  if (lm && lw) { lw.src = icon || ''; lw.style.display = icon ? 'block' : 'none'; lm.style.display = icon ? 'none' : 'block'; }
  const login = $('#login');
  const wm = icon ? `url("${icon}")` : 'none';
  if (login) login.style.setProperty('--wm', wm);
  document.documentElement.style.setProperty('--wm', wm);
  logo = localStorage.getItem(LOGO_KEY) || null;   // logo des PDF
}

async function loadSettings() {
  const { data, error } = await H.sb.from('hub_settings').select('key,value');
  if (error || !data) return;
  const get = k => (data.find(r => r.key === k)?.value || {}).data || null;
  const icon = get('icon'), full = get('logo');
  try {
    if (icon) localStorage.setItem(ICON_KEY, icon); else localStorage.removeItem(ICON_KEY);
    if (full) localStorage.setItem(LOGO_KEY, full); else localStorage.removeItem(LOGO_KEY);
  } catch { /* stockage plein : on garde la version en mémoire */ }
  applyBranding();
}

async function saveBrand(key, dataUrl) {
  if (dataUrl) await run('Identité', () => H.sb.from('hub_settings').upsert({ coach_id: H.user.id, key, value: { data: dataUrl } }, { onConflict: 'coach_id,key' }));
  else await run('Identité', () => H.sb.from('hub_settings').delete().eq('key', key));
  const ls = key === 'icon' ? ICON_KEY : LOGO_KEY;
  if (dataUrl) localStorage.setItem(ls, dataUrl); else localStorage.removeItem(ls);
  if (key === 'logo') { logo2 = null; localStorage.removeItem(LOGO2_KEY); const b = $('#btn-logo2'); if (b) b.textContent = '🖼 Logo signature'; }
  applyBranding();
}

function renderSettings() {
  const icon = localStorage.getItem(ICON_KEY), full = localStorage.getItem(LOGO_KEY);
  const card = (key, title, desc, src, bg) => `
    <div class="card">
      <div class="card-header"><h2>${title}</h2></div>
      <p class="hint">${desc}</p>
      <div style="display:flex;align-items:center;gap:1.2rem;flex-wrap:wrap">
        <div style="width:${key === 'icon' ? 120 : 240}px;height:120px;border-radius:14px;background:${bg};display:flex;align-items:center;justify-content:center;overflow:hidden;border:1px solid var(--border)">
          ${src ? `<img src="${src}" alt="${title}" style="max-width:88%;max-height:88%;object-fit:contain">` : `<span style="font-size:12px;color:#8990AC">Aucune image</span>`}
        </div>
        <div style="display:flex;gap:.5rem;flex-wrap:wrap">
          <button class="btn btn-primary" onclick="document.getElementById('set-${key}').click()">${src ? 'Remplacer' : 'Choisir un fichier'}</button>
          ${src ? `<button class="btn btn-secondary" onclick="removeBrand('${key}')">Retirer</button>` : ''}
        </div>
        <input type="file" id="set-${key}" accept="image/png,image/jpeg,image/svg+xml,image/webp" style="display:none" onchange="pickBrand('${key}', this)">
      </div>
    </div>`;
  $('#settings-page').innerHTML = `
    <div class="page-header"><h1>Identité visuelle</h1><div class="page-actions"><button class="btn btn-secondary" onclick="history.back()">← Retour</button></div></div>
    ${card('icon', 'Icône', "L'icône R : barre du haut, écran de connexion et grand filigrane en fond. Un PNG carré ou à fond transparent donne le meilleur rendu.", icon, '#ffffff')}
    ${card('logo', 'Logo principal', "Le logo complet : en-tête des comptes rendus PDF (lactate et vitesse ascensionnelle). Il est affiché ici sur fond blanc, comme dans les PDF.", full, '#ffffff')}
    <div class="card"><div class="card-header"><h2>Thème</h2></div>
      <p class="hint">Change l'apparence de l'appli. Les comptes rendus PDF ne changent pas.</p>
      <div style="display:flex;gap:.5rem;flex-wrap:wrap">
        <button class="btn ${H.theme === 'studio' ? 'btn-primary' : 'btn-secondary'}" onclick="setTheme('studio')">Studio clair</button>
        <button class="btn ${H.theme === 'night' ? 'btn-primary' : 'btn-secondary'}" onclick="setTheme('night')">Nuit marine</button>
      </div></div>
    <p class="hint">Les images sont enregistrées dans ton compte : tu les retrouves sur tous tes appareils.</p>`;
}
async function pickBrand(key, input) {
  const f = input.files[0]; input.value = ''; if (!f) return;
  try {
    const data = await readImage(f, key === 'icon' ? 512 : 1000);
    await saveBrand(key, data); renderSettings(); toast(key === 'icon' ? 'Icône enregistrée' : 'Logo enregistré');
  } catch (e) { toast(e.message || 'Échec', true); }
}
async function removeBrand(key) {
  try { await saveBrand(key, null); renderSettings(); toast('Image retirée'); } catch { /* message déjà affiché */ }
}
document.addEventListener('DOMContentLoaded', applyBranding);

function setTheme(n) { applyTheme(n); renderSettings(); }
