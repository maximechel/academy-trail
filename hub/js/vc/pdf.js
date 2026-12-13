// Compte rendu PDF — Ruthène Coach'in (vitesse critique ascensionnelle)
// Repris de l'appli VC ; le logo vient du logo enregistré dans le navigateur (bouton du haut).
const NAVY = [30, 45, 110], RED = [230, 62, 80], MUTED = [137, 144, 172], LINE = [227, 230, 239];
const ZC = { Z1: [46, 154, 136], Z2: [239, 162, 58], Z3: [230, 62, 80] };

async function logoInfo() {
  const src = localStorage.getItem('lactatepro_logo'); if (!src) return null;
  const dim = await new Promise(res => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res(null); i.src = src; });
  if (!dim || !dim.w || !dim.h) return null;
  const r = dim.w / dim.h; let w = 46, h = w / r; if (h > 18) { h = 18; w = h * r; }
  return { src, fmt: /^data:image\/jpe?g/.test(src) ? 'JPEG' : 'PNG', w, h };
}

export async function buildPdf({ athlete, d, r, slopes, check, chart, fmt: fmt0, fmtDate }) {
  const fmt = (...a) => fmt0(...a).replace(/[  ]/g, ' ');
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 16;
  const logo = await logoInfo();
  const txt = (s, x, y, o = {}) => { doc.setFont('helvetica', o.bold ? 'bold' : 'normal'); doc.setFontSize(o.size || 10); doc.setTextColor(...(o.color || NAVY)); doc.text(String(s).replace(/[^\u0000-\u00ff]/g, c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\u0000-\u00ff]/g, '?')), x, y, { align: o.align || 'left' }); };

  // En-tête
  if (logo) { try { doc.addImage(logo.src, logo.fmt, M, 12 + (18 - logo.h) / 2, logo.w, logo.h); } catch { /* logo illisible : on continue */ } }
  else txt("Ruthène Coach'in", M, 22, { size: 13, bold: true });
  txt('Test de vitesse critique ascensionnelle', W - M, 19, { align: 'right', size: 11, bold: true });
  txt(fmtDate(d.test_date), W - M, 25, { align: 'right', size: 9, color: MUTED });
  txt(athlete, M, 44, { size: 22, bold: true });
  txt(`Protocole 9 - 6 - 3 min en côte - pente moyenne : ${fmt(d.slope_test_pct, d.slope_test_pct % 1 ? 1 : 0)} %`, M, 51, { size: 9.5, color: MUTED });

  // Bandeau résultat
  doc.setFillColor(...NAVY); doc.roundedRect(M, 57, W - 2 * M, 34, 4, 4, 'F');
  txt('VC ascensionnelle', M + 8, 66, { size: 9, color: [200, 205, 225] });
  txt(`${fmt(r.vc)} m/h`, M + 8, 83, { size: 30, color: [255, 255, 255] });
  txt("D'asc (réserve au-dessus de la VC)", 112, 66, { size: 9, color: [200, 205, 225] });
  txt(`${fmt(r.dprime)} m`, 112, 77, { size: 16, color: [255, 255, 255] });
  const ql = { good: [126, 227, 210], warn: [255, 201, 112], bad: [255, 140, 152] }[r.quality.level];
  if (r.seVcPct != null && r.vc > 0 && r.dprime > 0) {
    txt(`±${fmt(r.seVcPct, 1)} %`, 112, 85, { size: 9, color: ql, bold: true });
    txt('Plus cette valeur est élevée, plus le résultat est à interpréter avec prudence.', 112, 89, { size: 6.5, color: [200, 205, 225] });
  } else txt(r.quality.label, 112, 86, { size: 9, color: ql, bold: true });

  // Zones
  let y = 104;
  txt(`Zones d'intensité sur la côte du test (${fmt(d.slope_test_pct, 1)} %)`, M, y, { size: 12, bold: true });
  y += 4;
  const zs = r.zones, labels = ['Endurance, sorties longues, allure ultra', 'Tempo et seuil en côte', "Fractionné court, dosé avec le D'asc"];
  zs.forEach((z, k) => {
    y += 10;
    doc.setFillColor(...ZC[z.id]); doc.roundedRect(M, y - 5, 3, 7, 1, 1, 'F');
    txt(`${z.id} - ${z.name}`, M + 6, y, { size: 11, bold: true });
    txt(labels[k], M + 6, y + 4.2, { size: 8, color: MUTED });
    const range = k === 0 ? `< ${fmt(z.to)} m/h` : k === 1 ? `${fmt(z.from)} - ${fmt(z.to)} m/h` : `> ${fmt(z.from)} m/h`;
    txt(range, W - M, y, { size: 11, align: 'right' });
    doc.setDrawColor(...LINE); doc.line(M, y + 6.5, W - M, y + 6.5);
  });

  // Correction de pente
  y += 18;
  txt('Zones selon la pente de la séance', M, y, { size: 12, bold: true });
  txt('Correction par le coût énergétique de la pente (Minetti et al., 2002). Estimation à recouper avec les sensations de l\'athlète.', M, y + 5, { size: 8, color: MUTED });
  y += 13;
  txt('Pente', M, y, { size: 8.5, color: MUTED }); txt('Z1 jusqu\'à', 70, y, { size: 8.5, color: MUTED, align: 'right' }); txt('Z2 jusqu\'à (VC)', 105, y, { size: 8.5, color: MUTED, align: 'right' });
  slopes.forEach(s => {
    y += 6.5;
    txt(`${fmt(s.p, s.p % 1 ? 1 : 0)} %${s.test ? '  (côte test)' : ''}`, M, y, { size: 10, bold: s.test });
    txt(`${fmt(s.z1)} m/h`, 70, y, { size: 10, align: 'right', bold: s.test });
    txt(`${fmt(s.vc)} m/h`, 105, y, { size: 10, align: 'right', bold: s.test });
  });
  if (chart) doc.addImage(chart, 'PNG', 115, y - slopes.length * 6.5 - 6, 79, 50);

  // Efforts
  y += 14;
  txt('Efforts retenus', M, y, { size: 12, bold: true });
  y += 7;
  ['Durée', 'D+', 'Vitesse asc.', 'FC moy.', 'FC max', 'Fichier'].forEach((h, i) => txt(h, [M, 40, 65, 100, 122, 145][i], y, { size: 8.5, color: MUTED }));
  d.efforts.forEach(e => {
    y += 6.5;
    txt(`${e.minutes} min`, M, y, { size: 10 });
    txt(`${fmt(e.dplus, 1)} m${e.edited ? ' *' : ''}`, 40, y, { size: 10 });
    txt(`${fmt(e.dplus / (e.minutes / 60))} m/h`, 65, y, { size: 10 });
    txt(e.hrMean ? `${fmt(e.hrMean)} bpm` : '-', 100, y, { size: 10 });
    txt(e.hrMax ? `${fmt(e.hrMax)} bpm` : '-', 122, y, { size: 10 });
    txt((e.fileName || '').slice(0, 24), 145, y, { size: 8, color: MUTED });
  });
  if (check && check.status !== 'na') { y += 7; txt(check.msg, M, y, { size: 8.5, bold: true, color: check.status === 'ok' ? [21, 128, 61] : [180, 83, 9] }); }
  if (d.efforts.some(e => e.edited)) { y += 5; txt('* D+ corrigé manuellement (repère au sol).', M, y, { size: 7.5, color: MUTED }); }
  if (d.notes) { y += 9; txt('Notes', M, y, { size: 10, bold: true }); const lines = doc.splitTextToSize(d.notes, W - 2 * M); txt(lines.slice(0, 4).join('\n'), M, y + 5, { size: 9 }); }

  // Pied de page
  const fy = 270;
  doc.setDrawColor(...LINE); doc.line(M, fy, W - M, fy);
  txt('Méthode de calcul, formules et références scientifiques : voir page 2.', M, fy + 5, { size: 7.5, color: MUTED });
  txt("Maxime Chelda - Préparation physique & sciences du sport - Ruthène Coach'in", M, fy + 17, { size: 8, bold: true });
  txt('294 avenue de Vabre, 12850 Onet-le-Château - 06 32 19 57 79 - ruthene-coachin.fr', M, fy + 21.5, { size: 8, color: MUTED });

  // ── Page 2 : méthode et références ──
  doc.addPage();
  let y2 = 24;
  txt('Méthode de calcul et références', M, y2, { size: 15, bold: true });
  doc.setDrawColor(...RED); doc.setLineWidth(0.8); doc.line(M, y2 + 3, M + 24, y2 + 3); doc.setLineWidth(0.2);
  y2 += 11;
  const H = t => { y2 += 2; txt(t, M, y2, { size: 10, bold: true }); y2 += 5; };
  const clean = t => String(t).replace(/[^\u0000-\u00ff]/g, c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\u0000-\u00ff]/g, '?'));
  const P = (t, o = {}) => { t = clean(t); const ls = doc.splitTextToSize(t, W - 2 * M - (o.indent || 0)); ls.forEach(l => { txt(l, M + (o.indent || 0), y2, { size: o.size || 8.5, color: o.color || [60, 66, 100] }); y2 += 4; }); };
  H('1. Mesure des efforts');
  P("Chaque fichier .fit est rééchantillonné à 1 Hz et l'altitude est lissée par une moyenne glissante de 7 s. Le D+ d'un effort est le gain d'altitude net (altitude finale moins altitude initiale) sur la fenêtre de durée t (9, 6 ou 3 min) qui donne le plus grand gain dans le fichier. Il peut être corrigé à la main (repère au sol, marqué *). La vitesse ascensionnelle est D+ / t, en m/h.");
  H('2. Modèle de vitesse critique');
  P("D+ = VC x t + D'. La droite est ajustée par moindres carrés ordinaires sur les points (t en heures, D+ en mètres). La pente est la VC ascensionnelle (m/h) ; l'ordonnée à l'origine est D' (m), la réserve de dénivelé au-dessus de la VC. Avec 3 efforts, l'ajustement ne dispose que d'un degré de liberté.");
  H('3. Fiabilité et contrôle des efforts');
  P("La valeur ± affichée sous la VC est l'erreur-type de la pente exprimée en % de la VC : sigma / racine(somme des (t - t moyen)²), avec sigma = racine(somme des résidus² / (n - 2)). Plus cette valeur est élevée, plus le résultat doit être interprété avec prudence. Le R² est donné à titre indicatif : avec 3 points, il est presque toujours proche de 1. Le caractère maximal de chaque effort est contrôlé en comparant sa FC max au pic de FC du test ; un écart de 6 bpm ou plus est signalé.");
  H('4. Zones d\'intensité');
  P("Z1 (modéré) : moins de 82 % de la VC. Z2 (lourd) : de 82 % à 100 % de la VC. Z3 (sévère) : au-dessus de la VC. La VC représente la frontière entre les domaines lourd et sévère (Jones et al., 2019). La limite Z1/Z2 à 82 % est une valeur par défaut choisie par le praticien et modifiable ; ce n'est pas une mesure individuelle (un test lactate ou ventilatoire serait nécessaire pour la situer).");
  H('5. Correction de la pente de la séance');
  P("Coût énergétique de la course (Minetti et al., 2002), avec i = pente en fraction : C(i) = 155,4 i^5 - 30,4 i^4 - 43,3 i^3 + 46,3 i^2 + 19,5 i + 3,6 (J/kg/m). À puissance métabolique constante, la vitesse ascensionnelle sur une pente p vaut : V(p) = V(test) x [C(i_test) / sin(theta_test)] / [C(i_p) / sin(theta_p)], avec theta = arctan(i). C'est une estimation : la vitesse ascensionnelle varie avec la pente (Hingrand et al., 2023) et le modèle suppose une course (pas de marche) sur toutes les pentes.");
  H('6. Temps limite au-dessus de la VC');
  P("t_lim = D' / (V - VC), pour une vitesse ascensionnelle V supérieure à la VC maintenue à vitesse constante. D' étant l'estimation la moins précise du modèle, ce temps est un ordre de grandeur.");
  H('Références');
  const R = [
    "Monod H, Scherrer J. The work capacity of a synergic muscular group. Ergonomics. 1965;8(3):329-338.",
    "Jones AM, Burnley M, Black MI, Poole DC, Vanhatalo A. The maximal metabolic steady state: redefining the \"gold standard\". Physiol Rep. 2019;7(10):e14098.",
    "Lipková, Struhár, Krajňák, Puda, Kumstát. Field-based tests for determining critical speed among runners and its practical application: a systematic review. Front Sports Act Living. 2025;7:1520914.",
    "Minetti AE, Moia C, Roi GS, Susta D, Ferretti G. Energy cost of walking and running at extreme uphill and downhill slopes. J Appl Physiol. 2002;93(3):1039-1046.",
    "Hingrand C, Olivier N, Combes A, Bensaid S, Daussin FN. Power is more relevant than ascensional speed to determine metabolic demand at different gradient slopes during running. J Strength Cond Res. 2023;37(11):2298-2301.",
  ];
  R.forEach(t => { P(t, { indent: 4, size: 8 }); y2 += 1; });
  doc.setDrawColor(...LINE); doc.line(M, 280, W - M, 280);
  txt("Maxime Chelda - Préparation physique & sciences du sport - Ruthène Coach'in", M, 285, { size: 8, bold: true });


  doc.save(`VC-ascensionnelle_${athlete.replace(/\s+/g, '-')}_${d.test_date}.pdf`);
}
