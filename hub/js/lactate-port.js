function defaultPaliers() {
  return Array.from({length:11}, (_,i) => ({ rang:i, valeur: i===0?0:null, fc:null, lactate:null }));
}

function autoFillSpeeds(fromIdx) {
  const m = document.getElementById('f-modalite').value;
  if (m !== 'Tapis roulant') return;
  const baseVal = formPaliers[fromIdx]?.valeur;
  if (baseVal === null || isNaN(baseVal)) return;
  for (let i = fromIdx + 1; i < formPaliers.length; i++) {
    const v = Math.round((baseVal + (i - fromIdx) * 1.2) * 10) / 10;
    formPaliers[i].valeur = v;
    const inp = document.getElementById(`pv-${i}`);
    if (inp) inp.value = v;
  }
}

function onModalChange() {
  const m = document.getElementById('f-modalite').value;
  document.getElementById('th-valeur').textContent = m === 'Tapis roulant' ? 'Vitesse (km/h)' : 'Puissance (W)';
}

function renderPaliersForm() {
  const tbody = document.getElementById('paliers-body');
  const m = document.getElementById('f-modalite').value;
  const isSpeed = m === 'Tapis roulant';
  tbody.innerHTML = formPaliers.map((p, i) => `
    <tr>
      <td><strong>${p.rang}</strong>${p.rang===0?' <span style="font-size:.7rem;color:var(--muted)">(repos)</span>':''}</td>
      <td>
        <input class="stage-inp" id="pv-${i}" type="number" value="${p.valeur!==null?p.valeur:''}"
          placeholder="—" step="${isSpeed?'.1':'10'}"
          onchange="formPaliers[${i}].valeur=this.value===''?null:parseFloat(this.value); if(${i}===1) autoFillSpeeds(1);"
          ${p.rang===0?'readonly style="background:#f8fafc;color:var(--muted)"':''}>
      </td>
      <td>
        <input class="stage-inp${p.rang>0&&p.fc!==null?' auto':''}" id="pf-${i}" type="number"
          value="${p.fc!==null?p.fc:''}"
          placeholder="${p.rang===0?'Saisir':'Auto'}"
          onchange="formPaliers[${i}].fc=this.value===''?null:parseFloat(this.value)">
      </td>
      <td>
        <input class="stage-inp" id="pl-${i}" type="number" value="${p.lactate!==null?p.lactate:''}"
          placeholder="—" step=".1"
          onchange="formPaliers[${i}].lactate=this.value===''?null:parseFloat(this.value)">
      </td>
    </tr>`).join('');
}

function addPalier() {
  formPaliers.push({ rang: formPaliers.length, valeur:null, fc:null, lactate:null });
  renderPaliersForm();
}
function removePalier() {
  if (formPaliers.length <= 2) return;
  formPaliers.pop(); renderPaliersForm();
}

function syncFormPaliers() {
  formPaliers.forEach((p,i) => {
    const vEl = document.getElementById(`pv-${i}`);
    const fEl = document.getElementById(`pf-${i}`);
    const lEl = document.getElementById(`pl-${i}`);
    if (vEl) p.valeur  = vEl.value===''  ? null : parseFloat(vEl.value);
    if (fEl) p.fc      = fEl.value===''  ? null : parseFloat(fEl.value);
    if (lEl) p.lactate = lEl.value===''  ? null : parseFloat(lEl.value);
  });
}

// ════════════════════════════════════════════════════
//  FC CALCULATION
// ════════════════════════════════════════════════════
function calcFcMeans() {
  const raw = document.getElementById('f-fc-raw').value.trim();
  if (!raw) { document.getElementById('fc-status').textContent = '⚠ Aucune donnée.'; return; }

  const vals = raw.split(/[\n,;\t ]+/)
    .map(v => parseInt(v)).filter(v => !isNaN(v) && v > 20 && v < 300);

  if (!vals.length) { document.getElementById('fc-status').textContent = '⚠ Aucune valeur valide.'; return; }

  const STAGE = 180, REST = 60, BLOCK = STAGE + REST;
  let count = 0;
  for (let i = 1; i < formPaliers.length; i++) {
    const start = (i-1) * BLOCK;
    const end   = start + STAGE;
    if (start >= vals.length) break;
    const slice = vals.slice(start, Math.min(end, vals.length));
    if (slice.length) {
      const mean = Math.round(slice.reduce((a,b)=>a+b,0) / slice.length);
      formPaliers[i].fc = mean;
      const el = document.getElementById(`pf-${i}`);
      if (el) { el.value = mean; el.classList.add('auto'); }
      count++;
    }
  }
  const mins = Math.floor(vals.length / 60);
  document.getElementById('fc-status').textContent =
    `✅ ${count} palier(s) · ${vals.length} s (${mins} min) de données`;
}

// ════════════════════════════════════════════════════
//  DMAX + LT1 + ZONES
// ════════════════════════════════════════════════════
async function calcZones() {
  syncFormPaliers();
  const fcMax = parseInt(document.getElementById('f-fcmax').value) || 0;
  if (!fcMax) { alert('Saisir la FC max.'); return; }

  const valid = formPaliers.filter(p => p.valeur !== null && p.lactate !== null && p.fc !== null);
  if (valid.length < 4) { alert('Au moins 4 paliers complets (vitesse/puissance + FC + lactate) sont nécessaires.'); return; }

  formResultats = computeZones(valid, fcMax);
  document.getElementById('zones-preview').style.display = 'block';
  document.getElementById('zones-preview').innerHTML = buildZonesHTML(
    formResultats, unite(document.getElementById('f-modalite').value)
  );
}

// ── Régression polynomiale (degré 3) pour la courbe ajustée / ModDmax ──
// Degré maximal 3, mais toujours au moins 2 points de moins que de mesures :
// la courbe est une régression (elle ne passe pas par tous les points), jamais une interpolation.
function fitDegree(n) { return Math.max(1, Math.min(3, n - 2)); }
function polyFit(xs, ys, deg) {
  deg = Math.min(deg, fitDegree(xs.length));
  const n = xs.length;
  const xMean = xs.reduce((a,b)=>a+b,0) / n;
  const xStd  = Math.sqrt(xs.reduce((s,x)=>s+(x-xMean)**2,0) / n) || 1;
  const xn = xs.map(x => (x - xMean) / xStd);
  const m = deg + 1;
  const A = xn.map(x => Array.from({length:m}, (_,j) => Math.pow(x,j)));
  const AtA = Array.from({length:m}, (_,i) => Array.from({length:m}, (_,j) => A.reduce((s,row)=>s+row[i]*row[j],0)));
  const Atb = Array.from({length:m}, (_,i) => A.reduce((s,row,k)=>s+row[i]*ys[k],0));
  return { coeffs: solveLinear(AtA, Atb), xMean, xStd };
}
function evalFit(model, x) {
  const xn = (x - model.xMean) / model.xStd;
  return model.coeffs.reduce((s,c,i)=>s+c*Math.pow(xn,i), 0);
}
function solveLinear(A, b) {
  const n = A.length;
  const M = A.map((row,i) => [...row, b[i]]);
  for (let col=0; col<n; col++) {
    let piv = col;
    for (let r=col+1; r<n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    [M[col], M[piv]] = [M[piv], M[col]];
    const pv = M[col][col];
    if (Math.abs(pv) < 1e-12) continue;
    for (let r=0; r<n; r++) {
      if (r === col) continue;
      const f = M[r][col] / pv;
      for (let c=col; c<=n; c++) M[r][c] -= f*M[col][c];
    }
  }
  return M.map((row,i) => row[n] / row[i]);
}
function interpAt(valid, x, key) {
  for (let i=0; i<valid.length-1; i++) {
    if (x >= valid[i].valeur && x <= valid[i+1].valeur) {
      const t = (x - valid[i].valeur) / (valid[i+1].valeur - valid[i].valeur);
      return valid[i][key] + t*(valid[i+1][key] - valid[i][key]);
    }
  }
  return x <= valid[0].valeur ? valid[0][key] : valid[valid.length-1][key];
}

function computeZones(valid, fcMax) {
  // — LT1 : dernier palier (à partir du 1er palier d'effort, valeur > 0) où lactate ≤ lactate(palier 1) + 0.5
  //   Le palier repos (valeur = 0) n'entre pas dans ce calcul, qu'il soit saisi ou non.
  const refIdx = valid.findIndex(p => p.valeur > 0);
  const ref = refIdx >= 0 ? refIdx : 0;
  const baseLactate = valid[ref].lactate;
  let lt1i = ref;
  for (let i = ref; i < valid.length; i++) {
    if (valid[i].lactate <= baseLactate + 0.5) lt1i = i; else break;
  }

  // — Courbe ajustée (régression polynomiale degré 3) + LT2 / ModDmax
  const seg = valid.slice(lt1i);
  const sp1 = valid[lt1i].valeur, fc1v = valid[lt1i].fc, lt1Lactate = valid[lt1i].lactate;
  let sp2, fc2v, lt2Lactate, fitCurve = null, dmaxLine = null;

  if (seg.length >= 4) {
    const xs = seg.map(s=>s.valeur), ys = seg.map(s=>s.lactate);
    const model = polyFit(xs, ys, 3);
    const x0 = xs[0], x1 = xs[xs.length-1];
    const y0 = Math.max(0, evalFit(model, x0)), y1 = Math.max(0, evalFit(model, x1));
    const dx = x1-x0, dy = y1-y0;
    const a = dy, b = -dx, c = -dy*x0 + dx*y0;
    const denom = Math.sqrt(a*a + b*b);

    const nPts = 100;
    fitCurve = [];
    let maxD = -1, bestX = x0;
    for (let i = 0; i <= nPts; i++) {
      const x = x0 + (x1-x0)*i/nPts;
      const y = Math.max(0, evalFit(model, x));
      fitCurve.push({ x, y });
      const d = denom > 0 ? Math.abs(a*x + b*y + c) / denom : 0;
      if (d > maxD) { maxD = d; bestX = x; }
    }
    sp2 = round1(bestX);
    lt2Lactate = Math.round(Math.max(0, evalFit(model, bestX)) * 10) / 10;
    fc2v = Math.round(interpAt(valid, bestX, 'fc'));
    dmaxLine = [{x:x0,y:y0},{x:x1,y:y1}];
  } else {
    const last = seg[seg.length-1];
    sp2 = last.valeur; fc2v = last.fc; lt2Lactate = last.lactate;
  }

  const [fc1, fc2] = [fc1v, fc2v];

  // — HR zones
  const z1maxHR  = Math.round(2*fc1 - fc2);
  const z1minHR  = Math.round(z1maxHR * 0.9);
  const z3maxHR  = Math.round(fc2 - 0.15*(fc2-fc1));
  const z4maxHR  = Math.round(fc2 + 0.5*(fc2-fc1));

  // — Speed zones
  const sp = (a, b) => round1(a + b*(sp2-sp1));
  const sp_z1min = round1(sp1 * 0.75);
  const sp_z1max = round1(sp1 * 0.9);
  const sp_z3max = round1(sp2 - 0.15*(sp2-sp1));
  const sp_z4max = round1(sp2 + 0.5*(sp2-sp1));
  const vma      = round1(valid[valid.length-1].valeur + 1); // dernier palier + 1 km/h = VMA
  const sp_z5max = vma;
  const sp_z6max = round1(vma * 1.30);
  const sp_z7max = round1(vma * 1.50);

  const zones = [
    { id:'Z1', nom:'Échauffement',                    minHR:z1minHR,   maxHR:z1maxHR,   minSp:sp_z1min,    maxSp:sp_z1max,    col:'#3b82f6' },
    { id:'Z2', nom:'Endurance fondamentale\n(Seuil 1)', minHR:z1maxHR,  maxHR:fc1,       minSp:sp_z1max,    maxSp:round1(sp1), col:'#22c55e' },
    { id:'Z3', nom:'Tempo',                           minHR:fc1,       maxHR:z3maxHR,   minSp:round1(sp1), maxSp:sp_z3max,    col:'#eab308' },
    { id:'Z4', nom:'Seuil 2',                         minHR:z3maxHR,   maxHR:z4maxHR,   minSp:sp_z3max,    maxSp:sp_z4max,    col:'#f97316' },
    { id:'Z5', nom:'VO2max',                  minHR:z4maxHR,   maxHR:fcMax,     minSp:sp_z4max,    maxSp:sp_z5max,    col:'#ef4444' },
    { id:'Z6', nom:'Anaérobie',               minHR:null,      maxHR:null,      minSp:sp_z5max,    maxSp:sp_z7max,    col:'#8b5cf6' },
  ];

  return {
    lt1:{ rang:lt1i, valeur:round1(sp1), fc:fc1, lactate:lt1Lactate },
    lt2:{ valeur:round1(sp2), fc:fc2, lactate:lt2Lactate },
    fcMax, zones,
    paliers: valid,
    fitCurve, dmaxLine,
  };
}

function buildZonesHTML(r, un) {
  const chips = `
    <div class="stat-grid" style="margin-bottom:1rem">
      <div class="stat-chip" style="border-left-color:${r.zones[2].col}">
        <div class="sc-label">LT1 — Seuil 1</div>
        <div class="sc-val">${r.lt1.valeur}<span class="sc-unit">${un}</span></div>
        <div class="sc-sub">${r.lt1.fc} bpm · ${r.lt1.lactate} mmol/L</div>
      </div>
      <div class="stat-chip" style="border-left-color:${r.zones[3].col}">
        <div class="sc-label">LT2 — Seuil 2 (Dmax)</div>
        <div class="sc-val">${r.lt2.valeur}<span class="sc-unit">${un}</span></div>
        <div class="sc-sub">${r.lt2.fc} bpm · ${r.lt2.lactate} mmol/L</div>
      </div>
      <div class="stat-chip" style="border-left-color:var(--navy)">
        <div class="sc-label">FC maximale</div>
        <div class="sc-val">${r.fcMax}<span class="sc-unit">bpm</span></div>
      </div>
    </div>`;
  const rows = r.zones.map(z => `
    <tr>
      <td><span class="zone-label zc-${z.id}">${z.id}</span></td>
      <td style="text-align:left">${z.nom}</td>
      <td>${z.minSp}</td><td>${z.maxSp}</td>
      <td>${z.minHR ?? '—'}</td><td>${z.maxHR ?? '—'}</td>
    </tr>`).join('');
  return chips + `
    <div class="table-wrap"><table>
      <thead><tr><th>Zone</th><th>Nom</th><th>${un} min</th><th>${un} max</th><th>FC min</th><th>FC max</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}

// ════════════════════════════════════════════════════
//  RESULTS VIEW
// ════════════════════════════════════════════════════
function renderResultsView(test) {
  const cl = lacClient();
  const r  = test.resultats;
  const un = unite(test.modalite);

  document.getElementById('res-title').textContent =
    `Test du ${fmtDate(test.date)} — ${test.modalite}`;

  // Stats chips
  if (r) {
    document.getElementById('res-stats').innerHTML = `
      <div class="stat-chip" style="border-left-color:${r.zones[2].col}">
        <div class="sc-label">LT1 — Seuil 1</div>
        <div class="sc-val">${r.lt1.valeur}<span class="sc-unit">${un}</span></div>
        <div class="sc-sub">${r.lt1.fc} bpm · ${r.lt1.lactate} mmol/L</div>
      </div>
      <div class="stat-chip" style="border-left-color:${r.zones[3].col}">
        <div class="sc-label">LT2 — Seuil 2 (Dmax)</div>
        <div class="sc-val">${r.lt2.valeur}<span class="sc-unit">${un}</span></div>
        <div class="sc-sub">${r.lt2.fc} bpm · ${r.lt2.lactate} mmol/L</div>
      </div>
      <div class="stat-chip" style="border-left-color:var(--navy)">
        <div class="sc-label">FC max</div>
        <div class="sc-val">${r.fcMax}<span class="sc-unit">bpm</span></div>
      </div>
      <div class="stat-chip">
        <div class="sc-label">Paliers</div>
        <div class="sc-val">${test.paliers.length}</div>
      </div>`;
  } else {
    document.getElementById('res-stats').innerHTML =
      `<div class="alert alert-warning">⚠ Aucun calcul de zones disponible pour ce test.</div>`;
  }

  // Zones table
  if (r) {
    document.getElementById('th-sp-min').textContent = `${un} min`;
    document.getElementById('th-sp-max').textContent = `${un} max`;
    document.getElementById('zones-body').innerHTML = r.zones.map(z => `
      <tr>
        <td><span class="zone-label zc-${z.id}">${z.id}</span></td>
        <td style="text-align:left">${z.nom}</td>
        <td>${z.minSp}</td><td>${z.maxSp}</td>
        <td>${z.minHR ?? '—'}</td><td>${z.maxHR ?? '—'}</td>
      </tr>`).join('');
  }

  showView('results');
  setBreadcrumb('results');
  setTimeout(() => drawCharts(test), 120);
}

// ════════════════════════════════════════════════════
//  CHARTS
// ════════════════════════════════════════════════════
function drawCharts(test) {
  const r  = test.resultats;
  const un = unite(test.modalite);
  const p  = test.paliers.filter(p => p.valeur !== null && p.lactate !== null);
  const pFC = test.paliers.filter(p => p.valeur !== null && p.fc !== null);

  if (chLactate) { chLactate.destroy(); chLactate = null; }
  if (chFC)      { chFC.destroy();      chFC      = null; }

  // ── LACTATE ──
  const lacPts = p.map(x => ({ x: x.valeur, y: x.lactate }));

  // Régression cubique (degré 3) à partir du seuil 1 (LT1) — évite l'oscillation sur le plateau initial
  const lt1Val = (r && r.lt1) ? r.lt1.valeur : null;
  const lacEffort = lacPts.filter(pt => lt1Val ? pt.x >= lt1Val : pt.x > 0);
  const lacXs = lacEffort.map(pt => pt.x);
  const lacYs = lacEffort.map(pt => pt.y);
  const lacModel = polyFit(lacXs, lacYs, 3);
  const lacXmin = lacXs[0], lacXmax = lacXs[lacXs.length - 1];
  const lacTrend = Array.from({ length: 80 }, (_, i) => {
    const x = lacXmin + (lacXmax - lacXmin) * i / 79;
    return { x, y: Math.max(0, evalFit(lacModel, x)) };
  });

  const lacDS = [
    // Courbe de tendance parabolique
    {
      label: 'Lactate (mmol/L)',
      data: lacTrend,
      borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,.08)',
      borderWidth: 2.5, pointRadius: 0, fill: true, tension: 0,
    },
    // Points mesurés
    {
      label: '_lacpts',
      data: lacPts,
      borderColor: '#E63E50', backgroundColor: '#fff',
      borderWidth: 2, pointRadius: 5, showLine: false, fill: false,
    },
  ];

  if (r) {
    if (r.dmaxLine) {
      lacDS.push({
        label: 'Droite Dmax', data: r.dmaxLine,
        borderColor:'#94a3b8', borderWidth:1.5, borderDash:[5,5], pointRadius:0, fill:false, tension:0,
      });
    } else if (p.length >= 2) {
      const f = p[0], l = p[p.length-1];
      lacDS.push({
        label: 'Droite Dmax', data: [{x:f.valeur,y:f.lactate},{x:l.valeur,y:l.lactate}],
        borderColor:'#94a3b8', borderWidth:1.5, borderDash:[5,5], pointRadius:0, fill:false, tension:0,
      });
    }
    lacDS.push({
      label: `LT1 (${r.lt1.valeur} ${un})`,
      data: [{x:r.lt1.valeur,y:0},{x:r.lt1.valeur,y:r.lt1.lactate+.3}],
      borderColor:'#22c55e', borderWidth:2, borderDash:[4,4],
      pointRadius:[0,8], pointBackgroundColor:'#22c55e', fill:false, tension:0,
    });
    lacDS.push({
      label: `LT2 / ModDmax (${r.lt2.valeur} ${un})`,
      data: [{x:r.lt2.valeur,y:0},{x:r.lt2.valeur,y:r.lt2.lactate+.3}],
      borderColor:'#ef4444', borderWidth:2, borderDash:[4,4],
      pointRadius:[0,8], pointBackgroundColor:'#ef4444', fill:false, tension:0,
    });
  }

  chLactate = new Chart(document.getElementById('ch-lactate'), {
    type:'line', data:{ datasets: lacDS },
    options:{
      responsive:true, maintainAspectRatio:false,
      scales:{
        x:{ type:'linear', title:{display:true,text:un==='km/h'?'Vitesse (km/h)':'Puissance (W)'} },
        y:{ title:{display:true,text:'Lactate (mmol/L)'}, min:0 }
      },
      plugins:{
        legend:{
          position:'bottom', labels:{
            boxWidth:12, font:{size:10},
            filter: item => !item.text.startsWith('_'),
          }
        }
      }
    }
  });

  // ── FC ──
  const xMin = pFC[0]?.valeur || 0;
  const xMax = pFC[pFC.length-1]?.valeur || 20;
  const fcPts = pFC.map(x => ({ x: x.valeur, y: x.fc }));

  // ── Régression linéaire FC ──
  const fcN = fcPts.length;
  const fcSX  = fcPts.reduce((s,p)=>s+p.x, 0);
  const fcSY  = fcPts.reduce((s,p)=>s+p.y, 0);
  const fcSXY = fcPts.reduce((s,p)=>s+p.x*p.y, 0);
  const fcSX2 = fcPts.reduce((s,p)=>s+p.x*p.x, 0);
  const fcSlope = fcN>1 ? (fcN*fcSXY - fcSX*fcSY)/(fcN*fcSX2 - fcSX*fcSX) : 0;
  const fcInter = fcN>1 ? (fcSY - fcSlope*fcSX)/fcN : (fcSY/fcN);
  const fcR2 = (() => {
    const yBar = fcSY/fcN;
    const ss_tot = fcPts.reduce((s,p)=>s+(p.y-yBar)**2, 0);
    const ss_res = fcPts.reduce((s,p)=>s+(p.y-(fcSlope*p.x+fcInter))**2, 0);
    return ss_tot > 0 ? 1 - ss_res/ss_tot : 1;
  })();
  const fcTrend = [{ x: xMin, y: fcSlope*xMin+fcInter }, { x: xMax, y: fcSlope*xMax+fcInter }];

  const fcDS = [
    // Droite de tendance (régression linéaire)
    {
      label: 'FC moyenne (bpm)',
      data: fcTrend,
      borderColor: '#1e3a5f', backgroundColor: 'rgba(30,58,95,.07)',
      borderWidth: 2.5, pointRadius: 0, fill: false,
      tension: 0,
    },
    // Points réels
    {
      label: '_fcpts',
      data: fcPts,
      borderColor: '#fff', backgroundColor: '#1e3a5f',
      borderWidth: 2, pointRadius: 5, showLine: false, fill: false,
    },
  ];

  if (r) {
    fcDS.push({ label:`FC LT1 (${r.lt1.fc} bpm)`, data:[{x:xMin,y:r.lt1.fc},{x:xMax,y:r.lt1.fc}], borderColor:'#22c55e', borderWidth:1.5, borderDash:[5,5], pointRadius:0, fill:false, tension:0 });
    fcDS.push({ label:`FC LT2 (${r.lt2.fc} bpm)`, data:[{x:xMin,y:r.lt2.fc},{x:xMax,y:r.lt2.fc}], borderColor:'#ef4444', borderWidth:1.5, borderDash:[5,5], pointRadius:0, fill:false, tension:0 });
    fcDS.push({ label:`FC max (${r.fcMax} bpm)`,  data:[{x:xMin,y:r.fcMax},{x:xMax,y:r.fcMax}],   borderColor:'#94a3b8', borderWidth:1,   borderDash:[3,3], pointRadius:0, fill:false, tension:0 });
  }

  chFC = new Chart(document.getElementById('ch-fc'), {
    type:'line', data:{ datasets: fcDS },
    options:{
      responsive:true, maintainAspectRatio:false,
      scales:{
        x:{ type:'linear', title:{display:true,text:un==='km/h'?'Vitesse (km/h)':'Puissance (W)'} },
        y:{ title:{display:true,text:'Fréquence cardiaque (bpm)'}, min:0 }
      },
      plugins:{
        legend:{
          position:'bottom', labels:{
            boxWidth:12, font:{size:10},
            filter: item => !item.text.startsWith('_'),
          }
        },
        title:{
          display:true,
          text:[
            'COURBE FRÉQUENCE CARDIAQUE — Relation linéaire vitesse / FC',
            `R² = ${fcR2.toFixed(3)}${fcR2>=0.99?' — excellente linéarité':fcR2>=0.97?' — très bonne linéarité':fcR2>=0.90?' — bonne linéarité':' — linéarité modérée'}`
          ],
          font:{ size:11, weight:'600' },
          color: H.theme === 'night' ? ['#ffffff','rgba(255,255,255,.6)'] : ['#1e3a5f','#64748b'],
          align:'start',
          padding:{ bottom:8 }
        }
      }
    }
  });
}

// ════════════════════════════════════════════════════
//  PDF GENERATION
// ════════════════════════════════════════════════════

// Rendu off-screen d'un graphique Chart.js à résolution fixe (pour PDF net)
function offscreenChartPNG(datasets, options, pxW, pxH) {
  const tmp = document.createElement('canvas');
  tmp.width = pxW; tmp.height = pxH;
  tmp.style.cssText = 'position:absolute;left:-9999px;top:-9999px;visibility:hidden';
  document.body.appendChild(tmp);
  setChartTheme(CHART_LIGHT);   // PDF : texte sombre sur fond blanc
  try {
    const ch = new Chart(tmp.getContext('2d'), {
      type:'line', data:{ datasets },
      options:{ ...options, animation:false, responsive:false, devicePixelRatio:1 },
    });
    const url = tmp.toDataURL('image/png', 1.0);
    ch.destroy();
    return url;
  } finally {
    setChartTheme(currentChartTheme());
    document.body.removeChild(tmp);
  }
}

async function genPDF() {
  const cl = lacClient();
  const test = (cl?.tests||[]).find(t => t.id === curTestId);
  if (!test?.resultats) { alert('Veuillez d\'abord calculer les zones.'); return; }
  document.getElementById('loading').style.display = 'flex';
  await new Promise(r => setTimeout(r, 250));
  try { await buildPDF(cl, test); }
  catch(e) { console.error(e); alert('Erreur PDF : ' + e.message); }
  finally   { document.getElementById('loading').style.display = 'none'; }
}

// Retourne les dimensions naturelles d'une image (data URL)
function getImgDims(src) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 1, h: 1 });
    img.src = src;
  });
}
// Calcule la taille d'affichage en respectant le ratio, dans une boîte max
function fitInBox(imgW, imgH, maxW, maxH) {
  const r = imgW / imgH;
  let w = maxW, h = maxW / r;
  if (h > maxH) { h = maxH; w = maxH * r; }
  return { w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10 };
}

async function buildPDF(cl, test, opts) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation:'portrait', unit:'mm', format:'a4' });
  const W = 210, H = 297, M = 14, CW = W - 2*M;
  const r = test.resultats, un = unite(test.modalite);

  // ── R² régression linéaire FC/vitesse ──────────────────
  const pals_fc = r.paliers.filter(p => p.valeur !== null && p.fc !== null);
  let r2fc = null;
  if (pals_fc.length >= 2) {
    const xs_fc = pals_fc.map(p => p.valeur);
    const ys_fc = pals_fc.map(p => p.fc);
    const n_fc  = xs_fc.length;
    const mx_fc = xs_fc.reduce((a,b)=>a+b,0)/n_fc;
    const my_fc = ys_fc.reduce((a,b)=>a+b,0)/n_fc;
    const num_fc = xs_fc.reduce((s,x,i)=>s+(x-mx_fc)*(ys_fc[i]-my_fc),0);
    const den_fc = xs_fc.reduce((s,x)=>s+(x-mx_fc)**2,0);
    if (den_fc > 0) {
      const sl_fc = num_fc/den_fc, b_fc = my_fc - sl_fc*mx_fc;
      const ss_res = ys_fc.reduce((s,y,i)=>s+(y-(sl_fc*xs_fc[i]+b_fc))**2,0);
      const ss_tot = ys_fc.reduce((s,y)=>s+(y-my_fc)**2,0);
      r2fc = ss_tot > 0 ? +(1 - ss_res/ss_tot).toFixed(3) : 1;
    }
  }

  // ── Vitesse max des paliers (pour calcul %) ─────────────
  const maxSpVal = Math.max(...r.paliers.filter(p=>p.valeur!==null).map(p=>p.valeur));

  // ── Helper allure min/km ────────────────────────────────
  const toAllure = v => {
    if (!v || v <= 0) return '—';
    const tot = 60 / v;
    const mins = Math.floor(tot);
    const secs = Math.round((tot - mins) * 60);
    return `${mins}'${String(secs).padStart(2,'0')}"`;
  };

  // ── Pré-calcul des dimensions des logos ──
  let logoFmt = 'PNG', logoPxW = 1, logoPxH = 1;
  if (logo) {
    try {
      logoFmt = logo.startsWith('data:image/jpeg')||logo.startsWith('data:image/jpg') ? 'JPEG' : 'PNG';
      const { w, h } = await getImgDims(logo);
      logoPxW = w; logoPxH = h;
    } catch{}
  }
  const logoP1 = fitInBox(logoPxW, logoPxH, 45, 22);  // header page 1
  const logoP2 = fitInBox(logoPxW, logoPxH, 32, 14);  // header page 2

  // Logo signature (pied de page) — logo2 si défini, sinon logo
  const sigSrc = logo2 || logo;
  let sigFmt = 'PNG', sigPxW = logoPxW, sigPxH = logoPxH;
  if (sigSrc && sigSrc !== logo) {
    try {
      sigFmt = sigSrc.startsWith('data:image/jpeg')||sigSrc.startsWith('data:image/jpg') ? 'JPEG' : 'PNG';
      const { w, h } = await getImgDims(sigSrc);
      sigPxW = w; sigPxH = h;
    } catch{}
  } else { sigFmt = logoFmt; }
  const logoFot = fitInBox(sigPxW, sigPxH, 40, 16);   // pied de page

  // Zone color arrays for autoTable
  const ZAcc = {
    Z1:[59,130,246], Z2:[34,197,94], Z3:[234,179,8],
    Z4:[249,115,22], Z5:[239,68,68], Z6:[139,92,246], Z7:[236,72,153]
  };
  const ZBg = {
    Z1:[219,234,254], Z2:[220,252,231], Z3:[254,249,195],
    Z4:[255,237,213], Z5:[254,226,226], Z6:[237,233,254], Z7:[252,231,243]
  };

  // ── PAGE 1 ──────────────────────────────────────────
  // Header sombre (même design que page 2)
  const H1hdr = 22;
  doc.setFillColor(15,23,42);
  doc.rect(0, 0, W, H1hdr, 'F');

  // Barre dégradée bleu → violet → rose
  const gradStepsP1 = 44;
  for (let gi = 0; gi < gradStepsP1; gi++) {
    const t = gi / gradStepsP1;
    let gr, gg, gb;
    if (t < 0.5) {
      const t2 = t * 2;
      gr = Math.round(37 + t2*(124-37)); gg = Math.round(99 + t2*(58-99)); gb = Math.round(235 + t2*(237-235));
    } else {
      const t2 = (t-0.5)*2;
      gr = Math.round(124 + t2*(219-124)); gg = Math.round(58 + t2*(39-58)); gb = Math.round(237 + t2*(119-237));
    }
    doc.setFillColor(gr,gg,gb);
    doc.rect(gi*(W/gradStepsP1), H1hdr, (W/gradStepsP1)+0.5, 2.5, 'F');
  }

  if (logo) {
    try { doc.addImage(logo, logoFmt, M, (H1hdr - logoP1.h) / 2, logoP1.w, logoP1.h, '', 'FAST'); } catch{}
  }

  doc.setTextColor(255,255,255);
  doc.setFontSize(15); doc.setFont(undefined,'bold');
  doc.text('COMPTE RENDU TEST D\'EFFORT', W/2, 10, {align:'center'});
  doc.setFontSize(8.5); doc.setFont(undefined,'normal');
  doc.text('Analyse Lactate & Fréquence Cardiaque', W/2, 17, {align:'center'});
  doc.text(fmtDate(test.date), W-M, 10, {align:'right'});

  // Client info
  const p1InfoY = H1hdr + 2.5 + 4;
  doc.setFillColor(248,250,252); doc.setDrawColor(226,232,240);
  doc.roundedRect(M, p1InfoY, CW, 20, 2, 2, 'FD');
  const labels6  = ['CLIENT','ÂGE','POIDS','TAILLE','MODALITÉ','FC MAX'];
  const clAge6 = getClientAge(cl);
  const values6  = [cl.nom, clAge6?clAge6+' ans':'—', cl.poids?cl.poids+' kg':'—', cl.taille?cl.taille+' cm':'—', test.modalite, r.fcMax+' bpm'];
  const xPos = [M+3, M+50, M+73, M+96, M+120, M+162];
  doc.setTextColor(100,116,139); doc.setFontSize(6.5);
  labels6.forEach((l,i) => doc.text(l, xPos[i], p1InfoY+6));
  doc.setTextColor(15,23,42); doc.setFontSize(9); doc.setFont(undefined,'bold');
  doc.text(cl.nom, xPos[0], p1InfoY+14); doc.setFont(undefined,'normal');
  values6.slice(1).forEach((v,i) => doc.text(v, xPos[i+1], p1InfoY+14));

  // ── LT1 / LT2 résumé compact (page 1, après client info) ──
  let curY = p1InfoY + 20 + 5;
  const sCardH = 16, sCardW = (CW - 4) / 2;
  const fcMaxVal2 = r.fcMax || 200;

  doc.setFillColor(240,253,244); doc.setDrawColor(187,247,208);
  doc.roundedRect(M, curY, sCardW, sCardH, 2, 2, 'FD');
  doc.setFillColor(34,197,94); doc.rect(M+3, curY+3, 3, sCardH-6, 'F');
  doc.setTextColor(100,116,139); doc.setFontSize(6); doc.setFont(undefined,'normal');
  doc.text('LT1 — SEUIL 1', M+9, curY+5.5);
  doc.setTextColor(21,128,61); doc.setFontSize(12); doc.setFont(undefined,'bold');
  doc.text(`${r.lt1.valeur} ${un}`, M+9, curY+11.5);
  doc.setFont(undefined,'normal'); doc.setFontSize(7); doc.setTextColor(100,116,139);
  doc.text(`${r.lt1.fc} bpm · ${Math.round(r.lt1.fc/fcMaxVal2*100)}% FC max · ${r.lt1.lactate} mmol/L`, M+9, curY+14.5);

  const lt2X = M + sCardW + 4;
  doc.setFillColor(255,241,242); doc.setDrawColor(254,205,211);
  doc.roundedRect(lt2X, curY, sCardW, sCardH, 2, 2, 'FD');
  doc.setFillColor(239,68,68); doc.rect(lt2X+3, curY+3, 3, sCardH-6, 'F');
  doc.setTextColor(100,116,139); doc.setFontSize(6); doc.setFont(undefined,'normal');
  doc.text('LT2 — SEUIL 2 (Dmax)', lt2X+9, curY+5.5);
  doc.setTextColor(190,18,60); doc.setFontSize(12); doc.setFont(undefined,'bold');
  doc.text(`${r.lt2.valeur} ${un}`, lt2X+9, curY+11.5);
  doc.setFont(undefined,'normal'); doc.setFontSize(7); doc.setTextColor(100,116,139);
  doc.text(`${r.lt2.fc} bpm · ${Math.round(r.lt2.fc/fcMaxVal2*100)}% FC max · ${r.lt2.lactate} mmol/L`, lt2X+9, curY+14.5);

  curY += sCardH + 7;

  // ── Zones d'entraînement (page 1) ──
  const isRun = un === 'km/h';
  doc.setTextColor(30,58,95); doc.setFontSize(7.5); doc.setFont(undefined,'bold');
  doc.text('ZONES D\'ENTRAÎNEMENT', M, curY);
  doc.setFont(undefined,'normal');
  curY += 5;

  const zColors = {
    Z1:{ acc:[14,165,233],  text:[3,105,161]   },
    Z2:{ acc:[34,197,94],   text:[21,128,61]   },
    Z3:{ acc:[234,179,8],   text:[161,98,7]    },
    Z4:{ acc:[249,115,22],  text:[194,65,12]   },
    Z5:{ acc:[244,63,94],   text:[190,18,60]   },
    Z6:{ acc:[139,92,246],  text:[109,40,217]  },
    Z7:{ acc:[236,72,153],  text:[190,24,93]   },
  };

  const rowH = 15;
  // Colonnes (sans colonne Allure)
  const bW = 14;
  const nX = M+bW+1;  const nW = 42;
  const fcX2 = nX+nW+1; const fcW2 = 55;
  const spX2 = fcX2+fcW2+1;
  const spW2 = M+CW-spX2;

  r.zones.forEach((z, idx) => {
    const zc = zColors[z.id] || { acc:[100,100,100], text:[50,50,50] };
    const ry = curY + idx*rowH;
    if (idx > 0) {
      doc.setDrawColor(226,232,240);
      doc.line(M, ry, M+CW, ry);
    }
    const midY = ry + rowH/2;
    const cellY = ry + 1.5;
    const cellH = rowH - 3;

    // Badge
    doc.setFontSize(8.5); doc.setFont(undefined,'bold');
    doc.setTextColor(...zc.text);
    doc.text(z.id, M+bW/2, midY, {align:'center'});
    doc.setFillColor(...zc.acc);
    doc.rect(M+2, midY+2.5, bW-4, 2.5, 'F');

    // Nom de zone
    doc.setFontSize(8); doc.setFont(undefined,'normal'); doc.setTextColor(51,65,85);
    const zLines = doc.splitTextToSize(z.nom, nW-1);
    const lh = 3.8;
    zLines.forEach((line, li) => doc.text(line, nX, midY - ((zLines.length-1)*lh)/2 + 1 + li*lh));

    // Cellule FC
    doc.setFillColor(248,250,252); doc.setDrawColor(226,232,240);
    doc.roundedRect(fcX2, cellY, fcW2, cellH, 1.5, 1.5, 'FD');
    const fcMidX = fcX2+fcW2/2;
    const fcMaxV = r.fcMax || 200;
    doc.setFontSize(5); doc.setFont(undefined,'normal'); doc.setTextColor(148,163,184);
    doc.text('Fréquence cardiaque', fcMidX, cellY+2.2, {align:'center'});
    if (z.minHR && z.maxHR) {
      const pMin = Math.round(z.minHR/fcMaxV*100), pMax = Math.round(z.maxHR/fcMaxV*100);
      doc.setFontSize(6); doc.setTextColor(100,116,139);
      doc.text(`${pMin}–${pMax} % FC max`, fcMidX, cellY+5.5, {align:'center'});
      doc.setFontSize(8.5); doc.setFont(undefined,'bold'); doc.setTextColor(15,23,42);
      doc.text(`${z.minHR}–${z.maxHR} bpm`, fcMidX, cellY+9.8, {align:'center'});
    } else if (z.minHR) {
      const pMin = Math.round(z.minHR/fcMaxV*100);
      doc.setFontSize(6); doc.setTextColor(100,116,139);
      doc.text(`> ${pMin} % FC max`, fcMidX, cellY+5.5, {align:'center'});
      doc.setFontSize(8.5); doc.setFont(undefined,'bold'); doc.setTextColor(15,23,42);
      doc.text(`> ${z.minHR} bpm`, fcMidX, cellY+9.8, {align:'center'});
    } else {
      doc.setFontSize(8); doc.setTextColor(160,170,185);
      doc.text('—', fcMidX, cellY+6.5, {align:'center'});
    }

    // Cellule Vitesse / Puissance
    doc.setFillColor(248,250,252); doc.setDrawColor(226,232,240);
    doc.roundedRect(spX2, cellY, spW2, cellH, 1.5, 1.5, 'FD');
    const spMidX = spX2+spW2/2;
    const pctMin2 = maxSpVal>0 ? Math.round(z.minSp/maxSpVal*100) : 0;
    const pctMax2 = maxSpVal>0 ? Math.round(z.maxSp/maxSpVal*100) : 0;
    const ulabel = isRun ? '% vit. max' : '% puis. max';
    const clabel = isRun ? 'Vitesse' : 'Puissance';
    doc.setFontSize(5); doc.setFont(undefined,'normal'); doc.setTextColor(148,163,184);
    doc.text(clabel, spMidX, cellY+2.2, {align:'center'});
    doc.setFontSize(6); doc.setTextColor(100,116,139);
    doc.text(`${pctMin2}–${pctMax2} ${ulabel}`, spMidX, cellY+5.5, {align:'center'});
    doc.setFontSize(8.5); doc.setFont(undefined,'bold'); doc.setTextColor(15,23,42);
    doc.text(`${z.minSp}–${z.maxSp} ${un}`, spMidX, cellY+9.8, {align:'center'});

  });

  // Note méthodologique (page 1)
  const noteY = curY + r.zones.length * rowH + 8;
  doc.setFontSize(8); doc.setTextColor(30,58,95); doc.setFont(undefined,'bold');
  doc.text('Note méthodologique', M, noteY);
  doc.setFont(undefined,'normal'); doc.setFontSize(7.5); doc.setTextColor(100,116,139);
  [
    `LT1 (Seuil 1) : dernier palier (à partir du palier 1) avant que le lactate n'augmente de +0,5 mmol/L.`,
    `LT2 (Seuil 2) : méthode Dmax — point de distance maximale à la droite reliant le premier et le dernier`,
    `point de la courbe lactate-${un} (à partir de LT1).`,
    `Les zones Z1–Z5 intègrent des plages de fréquence cardiaque et de ${un === 'km/h' ? 'vitesse' : 'puissance'}.`,
    `La zone Z6 (Anaérobie) regroupe les anciennes Z6–Z7 : de ${un === 'km/h' ? 'vitesse' : 'puissance'} anaérobie (pas de repère FC fiable).`,
  ].forEach((l, i) => doc.text(l, M, noteY + 5.5 + i*4.2));

  // ── PAGE 2 : courbes + tableau paliers ───────────────
  doc.addPage();

  // Header identique page 1
  const H2hdr = 22;
  doc.setFillColor(15,23,42);
  doc.rect(0, 0, W, H2hdr, 'F');
  const gradSteps = 44;
  for (let gi = 0; gi < gradSteps; gi++) {
    const t = gi / gradSteps;
    let gr, gg, gb;
    if (t < 0.5) {
      const t2 = t * 2;
      gr = Math.round(37 + t2*(124-37)); gg = Math.round(99 + t2*(58-99)); gb = Math.round(235 + t2*(237-235));
    } else {
      const t2 = (t-0.5)*2;
      gr = Math.round(124 + t2*(219-124)); gg = Math.round(58 + t2*(39-58)); gb = Math.round(237 + t2*(119-237));
    }
    doc.setFillColor(gr,gg,gb);
    doc.rect(gi*(W/gradSteps), H2hdr, (W/gradSteps)+0.5, 2.5, 'F');
  }
  if (logo) { try { doc.addImage(logo,logoFmt,M,(H2hdr-logoP2.h)/2,logoP2.w,logoP2.h,'','FAST'); } catch{} }
  doc.setTextColor(255,255,255);
  doc.setFontSize(13); doc.setFont(undefined,'bold');
  doc.text('COURBES D\'ANALYSE', W/2, 10, {align:'center'});
  doc.setFontSize(8); doc.setFont(undefined,'normal');
  doc.text(`${cl.nom} — ${fmtDate(test.date)}`, W/2, 17, {align:'center'});

  // ── Charts off-screen à 150 DPI pour un rendu net dans le PDF ──
  const chartH = 76;  // mm — ratio 2.4:1 avec CW=182mm, proportions élégantes
  const pxPerMm = 150 / 25.4;
  const pxW = Math.round(CW * pxPerMm);   // ~1075 px
  const pxH = Math.round(chartH * pxPerMm); // ~449 px

  const p_pdf  = r.paliers.filter(p => p.valeur !== null && p.lactate !== null);
  const pfc_pdf = r.paliers.filter(p => p.valeur !== null && p.fc !== null);

  // — Courbe Lactate : régression cubique (degré 3) à partir de LT1 ——
  const lacPts_p = p_pdf.map(x => ({ x: x.valeur, y: x.lactate }));
  const lt1Val_p = (r.lt1) ? r.lt1.valeur : null;
  const lacEffort_p = lacPts_p.filter(pt => lt1Val_p ? pt.x >= lt1Val_p : pt.x > 0);
  const lxs = lacEffort_p.map(pt => pt.x), lys = lacEffort_p.map(pt => pt.y);
  const lMod = polyFit(lxs, lys, 3);
  const lX0 = lxs[0], lX1 = lxs[lxs.length - 1];
  const lacTrend_p = Array.from({ length: 80 }, (_, i) => {
    const x = lX0 + (lX1 - lX0) * i / 79;
    return { x, y: Math.max(0, evalFit(lMod, x)) };
  });
  const lacDS_p = [
    { label:'Lactate (mmol/L)', data:lacTrend_p, borderColor:'#2563eb', backgroundColor:'rgba(37,99,235,.08)', borderWidth:2, pointRadius:0, fill:true, tension:0 },
    { label:'_pts', data:lacPts_p, borderColor:'#1e293b', backgroundColor:'#fff', borderWidth:1.5, pointRadius:4, showLine:false, fill:false },
  ];
  if (r.dmaxLine) lacDS_p.push({ label:'Droite Dmax', data:r.dmaxLine, borderColor:'#94a3b8', borderWidth:1.5, borderDash:[5,5], pointRadius:0, fill:false, tension:0 });
  lacDS_p.push({ label:`LT1 (${r.lt1.valeur} ${un})`, data:[{x:r.lt1.valeur,y:0},{x:r.lt1.valeur,y:r.lt1.lactate+.3}], borderColor:'#22c55e', borderWidth:1.5, borderDash:[4,4], pointRadius:[0,6], pointBackgroundColor:'#22c55e', fill:false, tension:0 });
  lacDS_p.push({ label:`LT2 / ModDmax (${r.lt2.valeur} ${un})`, data:[{x:r.lt2.valeur,y:0},{x:r.lt2.valeur,y:r.lt2.lactate+.3}], borderColor:'#ef4444', borderWidth:1.5, borderDash:[4,4], pointRadius:[0,6], pointBackgroundColor:'#ef4444', fill:false, tension:0 });

  // — Courbe FC : droite de tendance (régression linéaire) ——
  const fcPts_p = pfc_pdf.map(x => ({ x: x.valeur, y: x.fc }));
  const fN=fcPts_p.length, fSX=fcPts_p.reduce((s,p)=>s+p.x,0), fSY=fcPts_p.reduce((s,p)=>s+p.y,0);
  const fSXY=fcPts_p.reduce((s,p)=>s+p.x*p.y,0), fSX2=fcPts_p.reduce((s,p)=>s+p.x*p.x,0);
  const fSl=fN>1?(fN*fSXY-fSX*fSY)/(fN*fSX2-fSX*fSX):0, fIn=fN>1?(fSY-fSl*fSX)/fN:fSY/fN;
  const fX0=fcPts_p[0].x, fX1=fcPts_p[fcPts_p.length-1].x;
  const fcDS_p = [
    { label:'FC moyenne (bpm)', data:[{x:fX0,y:fSl*fX0+fIn},{x:fX1,y:fSl*fX1+fIn}], borderColor:'#1e3a5f', backgroundColor:'rgba(30,58,95,.07)', borderWidth:2, pointRadius:0, fill:false, tension:0 },
    { label:'_pts', data:fcPts_p, borderColor:'#fff', backgroundColor:'#1e3a5f', borderWidth:1.5, pointRadius:4, showLine:false, fill:false },
    { label:`FC LT1 (${r.lt1.fc} bpm)`, data:[{x:fX0,y:r.lt1.fc},{x:fX1,y:r.lt1.fc}], borderColor:'#22c55e', borderWidth:1.5, borderDash:[5,5], pointRadius:0, fill:false, tension:0 },
    { label:`FC LT2 (${r.lt2.fc} bpm)`, data:[{x:fX0,y:r.lt2.fc},{x:fX1,y:r.lt2.fc}], borderColor:'#ef4444', borderWidth:1.5, borderDash:[5,5], pointRadius:0, fill:false, tension:0 },
    { label:`FC max (${r.fcMax} bpm)`,  data:[{x:fX0,y:r.fcMax},{x:fX1,y:r.fcMax}],   borderColor:'#94a3b8', borderWidth:1,   borderDash:[3,3], pointRadius:0, fill:false, tension:0 },
  ];

  const xAxisOpts = { type:'linear', title:{ display:true, text:un==='km/h'?'Vitesse (km/h)':'Puissance (W)', font:{size:9} }, ticks:{ font:{size:8} } };
  const baseOpts  = {
    plugins:{ legend:{ position:'bottom', labels:{ boxWidth:10, font:{size:9}, filter:item=>!item.text.startsWith('_') } }, title:{display:false} },
    layout:{ padding:{ left:2, right:8, top:6, bottom:0 } },
  };
  const lacPng = offscreenChartPNG(lacDS_p, { ...baseOpts, scales:{ x:xAxisOpts, y:{ title:{display:true,text:'Lactate (mmol/L)',font:{size:9}}, ticks:{font:{size:8}}, min:0 } } }, pxW, pxH);
  const fcPng  = offscreenChartPNG(fcDS_p,  { ...baseOpts, scales:{ x:xAxisOpts, y:{ title:{display:true,text:'Fréquence cardiaque (bpm)',font:{size:9}}, ticks:{font:{size:8}}, min:0 } } }, pxW, pxH);

  let p2Y = H2hdr + 2.5 + 6;
  doc.setTextColor(30,58,95); doc.setFontSize(7.5); doc.setFont(undefined,'bold');
  doc.text('COURBE LACTATE', M, p2Y);
  doc.setFont(undefined,'normal');
  p2Y += 3;
  doc.addImage(lacPng, 'PNG', M, p2Y, CW, chartH);
  p2Y += chartH + 8;

  // Courbe FC
  doc.setTextColor(30,58,95); doc.setFontSize(7.5); doc.setFont(undefined,'bold');
  doc.text('COURBE FRÉQUENCE CARDIAQUE — Relation linéaire vitesse / FC', M, p2Y);
  if (r2fc !== null) {
    doc.setFont(undefined,'normal'); doc.setFontSize(7); doc.setTextColor(100,116,139);
    const r2Qual = r2fc >= 0.97 ? 'excellente linéarité' : r2fc >= 0.90 ? 'bonne linéarité' : 'linéarité modérée';
    doc.text(`R² = ${r2fc.toFixed(3)} — ${r2Qual}`, W-M, p2Y, {align:'right'});
  }
  doc.setFont(undefined,'normal');
  p2Y += 3;
  doc.addImage(fcPng, 'PNG', M, p2Y, CW, chartH);

  // ── Bandeau pied de page ──
  const total = doc.internal.getNumberOfPages();
  const FH  = 24;   // hauteur du bandeau signature en mm
  const REF_H = 13; // hauteur de l'encart références en mm
  const fy  = H - FH;
  const ry  = fy - REF_H; // y de l'encart références

  const REFS = [
    'Faude O, Kindermann W, Meyer T (2009). Lactate threshold concepts: how valid are they? Sports Med, 39(6):469–490.',
    'Bishop D, Jenkins DG, Mackinnon LT (1998). Plasma lactate parameters, Wpeak and Modified Dmax. Med Sci Sports Exerc, 30(8):1270–1275.',
    'Fleitas-Paniagua AR et al. (2024). Définition LT1 = lactatémie de base + 0,5 mmol/L. Cité in Olieslagers et al., Physiol Rep, 2026.',
  ];

  for (let i = 1; i <= total; i++) {
    doc.setPage(i);

    // ── Encart références ─────────────────────────────────
    doc.setFillColor(247, 249, 252);
    doc.rect(0, ry, W, REF_H, 'F');
    doc.setDrawColor(210, 218, 230);
    doc.line(0, ry, W, ry);

    doc.setFontSize(5.5); doc.setFont(undefined, 'bold');
    doc.setTextColor(80, 100, 130);
    doc.text('Références méthodologiques :', M, ry + 3.5);

    doc.setFont(undefined, 'normal');
    doc.setTextColor(100, 115, 140);
    REFS.forEach((ref, idx) => {
      doc.text(`${idx + 1}. ${ref}`, M, ry + 6.5 + idx * 2.3, { maxWidth: W - M * 2 });
    });

    // Fond blanc
    doc.setFillColor(255, 255, 255);
    doc.rect(0, fy, W, FH, 'F');

    // Ligne de séparation haute
    doc.setDrawColor(210, 218, 230);
    doc.line(0, fy, W, fy);

    // Logo signature (gauche, centré verticalement)
    if (sigSrc) {
      try {
        doc.addImage(sigSrc, sigFmt, M, fy + (FH - logoFot.h) / 2, logoFot.w, logoFot.h, '', 'FAST');
      } catch{}
    }

    // Séparateur vertical
    const sepX = M + logoFot.w + 6;
    doc.setDrawColor(200, 210, 225);
    doc.line(sepX, fy + 4, sepX, H - 4);

    // Coordonnées (alignées à droite)
    const rx = W - M;
    const ty = fy + 7;
    doc.setTextColor(30, 58, 95);
    doc.setFontSize(8.5); doc.setFont(undefined, 'bold');
    doc.text('Maxime Chelda', rx, ty, { align: 'right' });

    doc.setFont(undefined, 'normal');
    doc.setFontSize(7.5); doc.setTextColor(80, 100, 125);
    doc.text('Préparateur physique',    rx, ty + 4.5,  { align: 'right' });
    doc.text('06 32 19 57 79',          rx, ty + 9,    { align: 'right' });
    doc.text('maxime@ruthene-coachin.fr', rx, ty + 13.5, { align: 'right' });

    // Numéro de page (entre logo et coordonnées)
    doc.setFontSize(7); doc.setTextColor(160, 170, 185);
    doc.text(`${i} / ${total}`, W / 2, fy + FH - 3, { align: 'center' });
  }

  const filename = `LactatePro_${cl.nom.replace(/\s+/g,'_')}_${test.date}.pdf`;
  if (opts && opts.blob) return { filename, blob: doc.output('blob') };
  doc.save(filename);
}

function pdfChartPlaceholder(doc, x, y, w, h, label) {
  doc.setFillColor(248,250,252); doc.setDrawColor(226,232,240);
  doc.rect(x, y, w, h, 'FD');
  doc.setTextColor(160,160,160); doc.setFontSize(8);
  doc.text(label, x+w/2, y+h/2, {align:'center'});
}
