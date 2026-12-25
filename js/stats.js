// ¡Aprende! — js/stats.js : Écran Statistiques
// ═══════════════════════════════════════════════
// STATISTIQUES (inspiré de l'écran Statistiques d'Anki)
// Une seule série par graphique · teinte unique · info-bulle au survol / focus
// ═══════════════════════════════════════════════
let statsLang = 'es';
const STATS_HEAT = ['rgba(255,255,255,.06)', '#4a3c0c', '#7d6410', '#b8920f', '#ffd60a']; // séquentiel : une teinte, du sombre au clair
const STATS_BAR = '#ffd60a';

function openStats(lang) {
  statsLang = lang || currentLang || 'es';
  showScreen('screen-stats');
  renderStats();
}
function statsSetLang(lang) { statsLang = lang; renderStats(); }

function statsTip(e, el) {
  const tip = document.getElementById('stats-tip');
  if(!tip || !el) return;
  tip.textContent = '';
  const v = document.createElement('strong'); v.textContent = el.dataset.v || '';
  const l = document.createElement('div'); l.textContent = el.dataset.l || ''; l.style.cssText = 'opacity:.7;font-size:.7rem;margin-top:.15rem';
  tip.append(v, l);
  tip.style.display = 'block';
  const r = el.getBoundingClientRect();
  const x = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2));
  tip.style.left = x + 'px';
  tip.style.top = Math.max(8, r.top - tip.offsetHeight - 8) + 'px';
}
function statsTipHide() { const t = document.getElementById('stats-tip'); if(t) t.style.display = 'none'; }
function statsBindTips(root) {
  root.querySelectorAll('[data-v]').forEach(el => {
    el.addEventListener('pointerenter', e => statsTip(e, el));
    el.addEventListener('pointerleave', statsTipHide);
    el.addEventListener('focus', e => statsTip(e, el));
    el.addEventListener('blur', statsTipHide);
  });
}

function renderStats() {
  const lang = statsLang, day = 86400000, today = srsStartOfToday(), now = Date.now();
  try { crsTheme(lang); } catch(e) {}
  document.querySelectorAll('.stx-tab').forEach(b => b.classList.toggle('active', b.dataset.lang === lang));
  const log = srsRevlogLoad().filter(r => r[0].startsWith(lang + ':'));
  const cards = Object.entries(srsLoad()).filter(([k, c]) => c.lang === lang).map(([k, c]) => c);

  // ── Chiffres clés
  const todayLog = log.filter(r => r[1] >= today);
  const todayMin = Math.round(todayLog.reduce((a, r) => a + (r[5] || 0), 0) / 60000);
  const last30 = log.filter(r => r[1] >= dayAdd(today, -29) && r[3] === 2);
  const retention = last30.length ? Math.round(100 * last30.filter(r => r[2] > 0).length / last30.length) : null;
  const daysWith = new Set(log.map(r => dayStart(r[1])));
  let streak = 0;
  for(let d = 0; ; d++) { if(daysWith.has(dayAdd(today, -d))) streak++; else if(d > 0) break; }
  const cnt = { new: 0, learn: 0, young: 0, mature: 0, leech: 0 };
  cards.forEach(c => {
    if(!c.reps) cnt.new++;
    else if(c.st === 'learning' || c.st === 'relearning') cnt.learn++;
    else if((c.interval || 0) >= 21) cnt.mature++;
    else cnt.young++;
    if(c.leech) cnt.leech++;
  });

  // ── Tableau de bord ──
  const esc = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const dayKey = dayStart;
  const perDay = {};
  log.forEach(r => { const k = dayKey(r[1]); perDay[k] = (perDay[k] || 0) + 1; });
  const dueNow = srsDueCount(lang);
  const studied = cards.length - cnt.new;

  // Chiffres clés
  const ring = retention === null ? 0 : retention, C = 2 * Math.PI * 26;
  const kpi = (cls, icon, big, label, sub) => `<div class="dash-kpi ${cls}"><div class="dash-kpi-ic">${icon}</div><div class="dash-kpi-big">${big}</div><div class="dash-kpi-lbl">${label}</div>${sub ? `<div class="dash-kpi-sub">${sub}</div>` : ''}</div>`;
  let html = `<div class="dash-grid">
    ${kpi('k-sun', '🧠', dueNow, dueNow > 1 ? 'cartes à réviser' : 'carte à réviser', dueNow ? `<button class="dash-go" onclick="openSRS(statsLang)">Réviser →</button>` : 'tout est à jour')}
    ${kpi('k-coral', '🔥', streak, streak > 1 ? 'jours d\'affilée' : 'jour d\'affilée', streak ? 'continue !' : 'révise aujourd\'hui pour démarrer')}
    ${kpi('k-mint', '✅', todayLog.length, todayLog.length > 1 ? 'révisions aujourd\'hui' : 'révision aujourd\'hui', todayMin ? `${todayMin} min` : '')}
    <div class="dash-kpi k-sky"><div class="dash-ring"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" class="dash-ring-bg"/><circle cx="32" cy="32" r="26" class="dash-ring-fg" stroke-dasharray="${(C * ring / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 32 32)"/></svg><b>${retention === null ? '—' : retention + '<small>%</small>'}</b></div><div class="dash-kpi-lbl">rétention sur 30 jours</div><div class="dash-kpi-sub">${retention === null ? 'pas encore de données' : 'objectif : 90 %'}</div></div>
  </div>`;

  // Anglais : où j'en suis dans le programme C1
  if(lang === 'en') { try { html += c1DashHTML(); } catch(e) { console.warn('[C1] tableau de bord', e); } }

  // Mon paquet : répartition des cartes
  const segs = [['mature', 'Acquises', '≥ 21 jours', cnt.mature], ['young', 'Jeunes', '< 21 jours', cnt.young], ['learn', 'En apprentissage', 'vues récemment', cnt.learn], ['new', 'Nouvelles', 'pas encore vues', cnt.new]];
  const totalC = Math.max(1, cards.length);
  html += `<div class="stx-card"><div class="stx-h">Mon paquet <span class="stx-hsub">${studied} carte${studied > 1 ? 's' : ''} étudiée${studied > 1 ? 's' : ''} sur ${cards.length}</span></div>
    <div class="dash-stack">${segs.map(s => s[3] ? `<i class="sg-${s[0]}" style="flex:${s[3]}" data-v="${s[3]} carte${s[3] > 1 ? 's' : ''}" data-l="${s[1]}" tabindex="0"></i>` : '').join('')}</div>
    <div class="dash-legend">${segs.map(s => `<div class="dash-leg"><i class="sg-${s[0]}"></i><div><b>${s[1]}</b><span>${s[2]}</span></div><strong>${s[3]}<small>${Math.round(100 * s[3] / totalC)} %</small></strong></div>`).join('')}</div>
    ${(typeof lzList === 'function' && lzList(lang).length) ? `<button class="dash-go lz-go" onclick="lzOpen(statsLang)">🩸 ${lzList(lang).length} carte${lzList(lang).length > 1 ? 's' : ''} difficile${lzList(lang).length > 1 ? 's' : ''} · ouvrir l'atelier</button>` : ''}
    ${cnt.leech ? `<div class="dash-note">🩸 ${cnt.leech} carte${cnt.leech > 1 ? 's' : ''} difficile${cnt.leech > 1 ? 's' : ''} (ratée${cnt.leech > 1 ? 's' : ''} souvent)</div>` : ''}
  </div>`;

  // 7 derniers jours
  const w7 = [], prev7 = [];
  for(let i = 6; i >= 0; i--) { const t = dayAdd(today, -i); w7.push({ t, n: perDay[t] || 0 }); prev7.push(perDay[dayAdd(today, -i - 7)] || 0); }
  const sum7 = w7.reduce((a, b) => a + b.n, 0), sumP = prev7.reduce((a, b) => a + b, 0), max7 = Math.max(1, ...w7.map(x => x.n));
  const trend = sumP ? Math.round(100 * (sum7 - sumP) / sumP) : null;
  html += `<div class="stx-card"><div class="stx-h">7 derniers jours <span class="stx-hsub">${sum7} révisions · ${Math.round(sum7 / 7)} par jour${trend === null ? '' : ` · <b class="${trend >= 0 ? 'up' : 'down'}">${trend >= 0 ? '▲ +' : '▼ '}${trend} %</b> par rapport à la semaine d'avant`}</span></div>
    <div class="dash-week">${w7.map((x, i) => `<div class="dash-day${i === 6 ? ' today' : ''}"><span>${x.n || ''}</span><i style="height:${x.n ? Math.max(6, 100 * x.n / max7) : 0}%"></i><em>${new Date(x.t).toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')}</em></div>`).join('')}</div>
  </div>`;

  // Activité (26 semaines)
  const weeks = 26, startDow = (new Date(today).getDay() + 6) % 7; // lundi = 0
  const first = dayAdd(today, -(weeks * 7 - 7 + startDow));
  const maxDay = Math.max(1, ...Object.values(perDay));
  let cells = '', months = '', lastM = -1;
  for(let w = 0; w < weeks; w++) {
    const m0 = new Date(dayAdd(first, w * 7));
    months += `<span>${m0.getMonth() !== lastM && w < weeks - 2 ? m0.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '') : ''}</span>`; lastM = m0.getMonth();
    cells += '<div class="stx-heat-col">';
    for(let d = 0; d < 7; d++) {
      const k = dayAdd(first, w * 7 + d), dt = new Date(k);
      if(k > today) { cells += '<div class="stx-heat-cell" style="visibility:hidden"></div>'; continue; }
      const n = perDay[k] || 0, lvl = n === 0 ? 0 : Math.min(4, 1 + Math.floor(3 * n / maxDay));
      cells += `<div class="stx-heat-cell hl-${lvl}${k === today ? ' today' : ''}" data-v="${n} révision${n > 1 ? 's' : ''}" data-l="${dt.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}"></div>`;
    }
    cells += '</div>';
  }
  const activeDays = Object.keys(perDay).filter(k => +k >= first).length;
  html += `<div class="stx-card"><div class="stx-h">Activité · 6 mois <span class="stx-hsub">${activeDays} jour${activeDays > 1 ? 's' : ''} de révision · record ${maxDay === 1 && !log.length ? 0 : maxDay} en un jour</span></div>
    <div class="dash-heat-wrap"><div class="dash-months">${months}</div><div class="stx-heat">${cells}</div></div>
    <div class="stx-legend"><span>Aucune révision</span>${[0, 1, 2, 3, 4].map(l => `<i class="hl-${l}"></i>`).join('')}<span>Beaucoup</span></div>
    ${log.length ? '' : '<div class="stx-empty">L\'historique démarre avec ta première révision.</div>'}
  </div>`;

  // Prévisions : cartes à réviser sur les 30 prochains jours
  const fut = Array(30).fill(0);
  cards.forEach(c => { if(!c.reps) return; const i = Math.max(0, Math.round((dayKey(c.due) - today) / day)); if(i < 30) fut[i]++; });
  const maxF = Math.max(1, ...fut), totalWeek = fut.slice(0, 7).reduce((a, b) => a + b, 0);
  html += `<div class="stx-card"><div class="stx-h">À venir · 30 jours <span class="stx-hsub">${totalWeek} révisions dans les 7 jours · jusqu'à ${maxF} en un jour</span></div>
    <div class="stx-bars">${fut.map((n, i) => `<div class="stx-bar-hit${i === 0 ? ' now' : ''}" tabindex="0" data-v="${n} carte${n > 1 ? 's' : ''}" data-l="${i === 0 ? 'aujourd\'hui (+ retard)' : i === 1 ? 'demain' : 'dans ' + i + ' j'}"><div class="stx-bar" style="height:${n ? Math.max(4, 100 * n / maxF) : 0}%"></div></div>`).join('')}</div>
    <div class="stx-axis"><span>Auj.</span><span>+7 j</span><span>+14 j</span><span>+21 j</span><span>+29 j</span></div>
  </div>`;

  // Réponses (30 derniers jours, cartes en révision)
  const btn = [0, 0, 0, 0];
  last30.forEach(r => btn[r[2]]++);
  const totB = btn.reduce((a, b) => a + b, 0), maxB = Math.max(1, ...btn), names = ['Encore', 'Difficile', 'Bien', 'Facile'];
  html += `<div class="stx-card"><div class="stx-h">Tes réponses · 30 jours <span class="stx-hsub">sur les cartes déjà apprises</span></div>
    ${totB ? `<div class="dash-ans">${btn.map((n, i) => `<div class="dash-an"><em>${names[i]}</em><div class="dash-an-track"><i class="g-${i}" style="width:${Math.max(n ? 3 : 0, 100 * n / maxB)}%"></i></div><strong>${Math.round(100 * n / totB)} %<small>${n}</small></strong></div>`).join('')}</div>` : '<div class="stx-empty">Rien pour l\'instant : réponds à quelques cartes déjà apprises.</div>'}
  </div>`;

  const box = document.getElementById('stats-content');
  box.innerHTML = html;
  statsBindTips(box);
}

function srsAddNew() {
  const lang = srsState.lang;
  const data = srsLoad();
  const deck = getDeckForLang(lang);
  let added = 0;
  const addedKeys = [];
  shuffle([...deck]).forEach(card => {
    if(added >= 10) return;
    if(!card) return;
    const word = lang === 'es' ? card.es : lang === 'ln' ? card.ln : card.en;
    if(!word) return;
    const k = srsKey(lang, word);
    if(!data[k]) {
      const fr = lang === 'es' ? card.fr : lang === 'ln' ? card.fr : card.fr;
      data[k] = { ef: 2.5, interval: 0, reps: 0, due: Date.now(), lang, word, fr };
      addedKeys.push(k);
      added++;
    }
  });
  if(added > 0) {
    srsSave(data);
    srsState._extraNew = (srsState._extraNew || 0) + added;
    showToast(`✨ +${added} cartes ajoutées`, 'correct-toast');
  } else {
    showToast('📚 Tous les mots sont déjà dans le SRS !', 'info-toast');
  }
  srsRefresh();
}

function srsUnlockMore(n) {
  srsState._extraNew = (srsState._extraNew || 0) + n;
  showToast(`🔓 +${n} nouvelles cartes débloquées`, 'correct-toast');
  srsRefresh();
}

// ── Annuaire de tous les mots ──
let _dirData = null;
function buildDirectoryData(lang) {
  const srsData = srsLoad();
  const sources = { vocab: [], journal: [], courses: [] };
  // 1. Vocabulaire de base (DATA / ENGLISH / LINGALA)
  const deck = getDeckForLang(lang);
  deck.forEach(c => {
    if(!c) return;
    const w = lang === 'es' ? c.es : lang === 'ln' ? c.ln : c.en;
    if(!w) return;
    const k = srsKey(lang, w);
    const srs = srsData[k];
    sources.vocab.push({ word: w, fr: c.fr || '', srs });
  });
  // 2. Journal (from JOURNAL_SESSIONS array, not localStorage)
  const seenJ = new Set();
  if(typeof JOURNAL_SESSIONS !== 'undefined') {
    JOURNAL_SESSIONS.forEach(s => {
      const words = s[lang] || [];
      words.forEach(pair => {
        if(!Array.isArray(pair)) return;
        const w = pair[0], fr = pair[1] || '';
        if(!w || seenJ.has(w.toLowerCase())) return;
        seenJ.add(w.toLowerCase());
        const k = srsKey(lang, w);
        sources.journal.push({ word: w, fr, srs: srsData[k] });
      });
    });
  }
  // 3. Cours (leçons débloquées)
  const crs = COURSES[lang];
  if(crs && crs.units) {
    crs.units.forEach(u => {
      (u.w || []).forEach(w => {
        const word = w[0], fr = w[1] || '';
        const k = srsKey(lang, word);
        sources.courses.push({ word, fr, unit: u.t || '', srs: srsData[k] });
      });
    });
  }
  // 4. Cartes acquises (prochaine révision dans 21 jours ou plus) : même règle que le compteur « Acquis » et le plan C1
  const frOf = {};
  [...sources.vocab, ...sources.journal, ...sources.courses].forEach(x => { const k = srsKey(lang, x.word); if(!frOf[k]) frOf[k] = x; });
  sources.mastered = Object.entries(srsData)
    .filter(([k, c]) => c && c.lang === lang && c.reps > 0 && c.interval >= 21)
    .map(([k, c]) => { const w = frOf[k]; return { word: w ? w.word : k.split(':').slice(1).join(':'), fr: w ? w.fr : '', srs: c, mastered: true }; });
  return sources;
}

function srsStatusLabel(srs) {
  if(!srs) return '<span style="color:var(--muted);font-size:.7rem">pas dans SRS</span>';
  if(!srs.reps) return '<span style="color:#e91e63;font-size:.7rem">nouveau</span>';
  if(srs.interval >= 21) return '<span style="color:#4caf50;font-size:.7rem">acquis</span>';
  return '<span style="color:#fb923c;font-size:.7rem">en cours</span>';
}

function showDirectory(startTab) {
  const lang = srsState.lang || currentLang || 'es';
  _dirData = buildDirectoryData(lang);
  const modal = document.getElementById('srs-directory-modal');
  modal.style.display = '';
  // Tabs
  const tabs = document.getElementById('dir-tabs');
  const counts = { vocab: _dirData.vocab.length, journal: _dirData.journal.length, courses: _dirData.courses.length };
  counts.mastered = _dirData.mastered.length;
  const total = counts.vocab + counts.journal + counts.courses;
  const labels = { all: `Tous (${total})`, mastered: `✨ Acquis (${counts.mastered})`, vocab: `📚 Vocabulaire (${counts.vocab})`, journal: `📅 Journal (${counts.journal})`, courses: `🎓 Cours (${counts.courses})` };
  tabs.innerHTML = Object.entries(labels).map(([k, v]) =>
    `<button class="dir-tab${k === 'all' ? ' active' : ''}" data-dir-tab="${k}" onclick="setDirTab('${k}')" style="padding:.35rem .7rem;border-radius:8px;border:1px solid var(--border);background:${k === 'all' ? 'var(--accent)' : 'var(--surface)'};color:var(--text);font-size:.72rem;cursor:pointer">${v}</button>`
  ).join('');
  document.getElementById('dir-search').value = '';
  setDirTab(startTab && labels[startTab] ? startTab : 'all');
}

function setDirTab(tab) {
  document.querySelectorAll('.dir-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.dirTab === tab);
    b.style.background = b.dataset.dirTab === tab ? 'var(--accent)' : 'var(--surface)';
  });
  window._dirTab = tab;
  filterDirectory();
}

function filterDirectory() {
  if(!_dirData) return;
  const q = (document.getElementById('dir-search').value || '').toLowerCase().trim();
  const tab = window._dirTab || 'all';
  let items = [];
  if(tab === 'mastered') _dirData.mastered.forEach(w => items.push({ ...w, src: '✨' }));
  if(tab === 'all' || tab === 'vocab') _dirData.vocab.forEach(w => items.push({ ...w, src: '📚' }));
  if(tab === 'all' || tab === 'journal') _dirData.journal.forEach(w => items.push({ ...w, src: '📅' }));
  if(tab === 'all' || tab === 'courses') _dirData.courses.forEach(w => items.push({ ...w, src: '🎓' }));
  if(q) items = items.filter(w => w.word.toLowerCase().includes(q) || w.fr.toLowerCase().includes(q));
  // Ordre alphabétique ; les acquises : celles qui reviennent le plus tard d'abord
  if(tab === 'mastered') items.sort((a, b) => (b.srs.due || 0) - (a.srs.due || 0));
  else items.sort((a, b) => a.word.localeCompare(b.word, undefined, { sensitivity: 'base' }));
  const box = document.getElementById('dir-content');
  if(!items.length) {
    box.innerHTML = '<div style="text-align:center;color:var(--muted);padding:2rem;font-size:.85rem">Aucun mot trouvé</div>';
    return;
  }
  let html = `<div style="font-size:.72rem;color:var(--muted);margin-bottom:.6rem">${items.length} mot${items.length > 1 ? 's' : ''}${tab === 'mastered' ? ' acquis · prochaine révision dans 3 semaines ou plus' : ''}</div>`;
  const dirLang = srsState.lang || currentLang || 'es';
  window._dirItems = items;
  items.forEach((w, wi) => {
    const hasF = !!ficheFind(dirLang, w.word);
    html += `<div ${hasF ? `class="dir-row has-fiche" role="button" tabindex="0" onclick="openFiche('${dirLang}', window._dirItems[${wi}].word)"` : 'class="dir-row"'} style="display:flex;justify-content:space-between;align-items:center;padding:.55rem .7rem;border-bottom:1px solid rgba(255,255,255,.05);gap:.5rem">`;
    html += `<div style="flex:1;min-width:0"><div style="font-size:.85rem;color:var(--accent2);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${w.word}</div><div style="font-size:.75rem;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${w.fr}</div></div>`;
    html += `<div style="display:flex;align-items:center;gap:.5rem;flex-shrink:0"><span style="font-size:.75rem">${w.src}</span>${w.mastered ? `<span class="dir-ivl">${w.srs.due <= Date.now() ? 'à revoir' : 'revient dans ' + srsFormatDelay(w.srs.due - Date.now())}</span>` : srsStatusLabel(w.srs)}${hasF ? '<span class="dir-chev" aria-hidden="true">›</span>' : ''}</div>`;
    html += `</div>`;
  });
  box.innerHTML = html;
}

function closeDirectory() {
  document.getElementById('srs-directory-modal').style.display = 'none';
  _dirData = null;
}

// ── Historique des révisions (comme le « revlog » d'Anki) ──
// entrée : [clé, horodatage ms, note 0-3, type (0 nouvelle · 1 apprentissage · 2 révision · 3 réapprentissage), intervalle j, durée ms]
// ── In-memory cache for revlog (11+ call sites)
let _srsRevlogCache = null;
function srsRevlogLoad() { try { if (_srsRevlogCache) return _srsRevlogCache; _srsRevlogCache = JSON.parse(localStorage.getItem('srs_revlog') || '[]'); return _srsRevlogCache; } catch(e) { return []; } }
function srsRevlogSave(log) { try { _srsRevlogCache = log; localStorage.setItem('srs_revlog', JSON.stringify(log)); } catch(e) { console.warn('[Aprende] revlog non sauvegardé', e); } }
function srsRevlogInvalidateCache() { _srsRevlogCache = null; }
function srsStartOfToday() { return dayStart(); }   // 4 h du matin (js/day.js)

// ── Limite de nouvelles cartes par jour (par langue) ──
// Chaque langue a sa limite (« srs_new_per_day_en »…). Sans réglage propre, elle reprend l'ancienne limite commune.
function srsNewPerDay(lang) {
  lang = lang || (typeof srsState !== 'undefined' && srsState.lang) || currentLang;
  let v = parseInt(localStorage.getItem('srs_new_per_day_' + lang), 10);
  if(isNaN(v)) v = parseInt(localStorage.getItem('srs_new_per_day'), 10);
  return isNaN(v) ? SRS_CFG.defaultNewPerDay : v;
}
function srsSetNewPerDay(delta, lang) {
  lang = lang || srsState.lang || currentLang;
  const v = Math.min(100, Math.max(0, srsNewPerDay(lang) + delta));
  localStorage.setItem('srs_new_per_day_' + lang, String(v));
  srsRefresh();
}
function srsIntroducedToday(lang) {
  const start = srsStartOfToday();
  return srsRevlogLoad().filter(r => r[1] >= start && r[3] === 0 && r[0].startsWith(lang + ':')).length;
}

// ── Familles de mots (équivalent des « siblings » d'Anki) ──
// Deux nouvelles cartes d'une même famille (maleta / maletero / maletín) ne sont pas montrées le même jour.
// Seuls les mots seuls ont une famille (4 premières lettres) : une expression n'est jamais reportée à cause de son premier mot.
function srsFamilyKey(word) {
  let w = String(word).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[¡!¿?.,()\[\]\/'’-]/g, ' ').trim();
  w = w.replace(/^(el|la|los|las|un|una|to|a|an|the)\s+/, '');
  const parts = w.split(/\s+/).filter(Boolean);
  if(parts.length > 1) return 'phrase:' + parts.join(' ');   // expressions (I have…, my…, get over, hold off) : chacune sa famille
  let first = (parts[0] || w);
  if(/^ko[a-z]{3,}/.test(first)) first = first.slice(2);   // verbes lingala : ko-bosana → bosana
  return first.length < 4 ? first : first.slice(0, 4);
}

function srsIsIntraday(c) { return (c.st === 'learning' || c.st === 'relearning') && c.step != null; }

// ── Lissage de la charge ──
// On regarde les 7 prochains jours : si un jour dépasse la charge max (révisions de mots + cartes en plus),
// on coupe les nouvelles cartes ; s'il en approche (80 %), on les divise par deux.
const SRS_SMOOTH_DEFAULT = 100;
function srsSmoothCap() { const v = parseInt(localStorage.getItem('srs_smooth_cap'), 10); return isNaN(v) ? SRS_SMOOTH_DEFAULT : v; }
function srsSetSmoothCap(delta) { const v = Math.min(400, Math.max(0, srsSmoothCap() + delta)); localStorage.setItem('srs_smooth_cap', String(v)); srsRefresh(); }
function srsForecast(lang, days) {
  days = days || 7; const sod = srsStartOfToday(), D = 864e5, out = new Array(days).fill(0);
  const put = due => { const i = Math.floor((due - sod) / D) - 1; if(i >= 0 && i < days) out[i]++; };
  const data = srsLoad(); for(const k in data) { const c = data[k]; if(c && c.lang === lang && c.reps && c.due && !srsHidden(k, c, data)) put(c.due); }
  try { if(typeof xcLoad === 'function') { const x = xcLoad(); for(const k in x) if(k.split(':')[1] === lang && x[k].reps && x[k].due && !xcHidden(k)) put(x[k].due); } } catch(e) {}
  try { if(lang === 'es' && typeof conjLoad === 'function') { const c = conjLoad(); for(const k in c) if(c[k] && c[k].reps && c[k].due && conjOpen(conjParse(k).tense)) put(c[k].due); } } catch(e) {}
  try { if(lang === 'en' && typeof gramLoad === 'function' && gramPerDay()) { const g = gramLoad(); for(const k in g) if(g[k] && g[k].reps && g[k].due) put(g[k].due); } } catch(e) {}
  return out;
}
function srsSmooth(lang) {
  const cap = srsSmoothCap(); if(!cap) return { factor: 1 };
  const f = srsForecast(lang), peak = Math.max(...f), day = f.indexOf(peak);
  const factor = peak >= cap ? 0 : peak >= cap * 0.8 ? 0.5 : 1;
  return { factor, peak, day, cap };
}

// ── Tes mots d'abord ──
// Les mots des unités « Perso » (tirés de tes listes de génère) passent avant le paquet général :
// jusqu'aux deux tiers des nouvelles cartes du jour, les unités les plus récentes d'abord.
const SRS_PERSO_SHARE = 2 / 3;
let _srsPersoCache = {};
function srsPersoOrder(lang) {
  if(_srsPersoCache[lang]) return _srsPersoCache[lang];
  const order = new Map();
  try {
    const C = COURSES[lang]; if(!C) return order;
    const si = (C.sections || []).findIndex(x => x && x[0] === 'Perso'); if(si < 0) return order;
    const units = (C.units || []).filter(u => u.s === si).reverse();
    let i = 0; units.forEach(u => (u.w || []).forEach(w => { if(w && w[0]) { const k = srsKey(lang, w[0]); if(!order.has(k)) order.set(k, i++); } }));
  } catch(e) {}
  return (_srsPersoCache[lang] = order);
}
function srsIsPerso(lang, key) { return srsPersoOrder(lang).has(key); }

// ── Mode rattrapage ──
// Quand trop de révisions sont en retard (dues avant aujourd'hui), on plafonne les révisions du jour,
// les plus oubliées d'abord, et on met les nouvelles cartes de cette langue en pause jusqu'au retour à la normale.
const SRS_CATCHUP = { on: 60, off: 20, perDay: 40 };
function srsCatchupState(lang) { try { return localStorage.getItem('srs_catchup_' + lang) || ''; } catch(e) { return ''; } }
function srsCatchupActive(lang, overdue) {
  let st = srsCatchupState(lang);
  if(st === 'off') return false;                       // désactivé à la main
  if(st !== '1' && overdue > SRS_CATCHUP.on) st = '1';
  else if(st === '1' && overdue <= SRS_CATCHUP.off) st = '0';
  try { localStorage.setItem('srs_catchup_' + lang, st || '0'); } catch(e) {}
  return st === '1';
}
function srsCatchupSet(lang, on) {
  try { localStorage.setItem('srs_catchup_' + lang, on ? '1' : 'off'); } catch(e) {}
  srsState._catchupExtra = 0; srsRefresh();
}
function srsReviewedToday(lang) {
  const start = srsStartOfToday();
  return srsRevlogLoad().filter(r => r[1] >= start && r[3] >= 2 && r[0].startsWith(lang + ':')).length;
}
// Probabilité de se souvenir de la carte maintenant (FSRS) : plus elle est basse, plus la carte passe tôt
function srsRecallNow(e, now) {
  if(e.s && e.lr && typeof fsrsR === 'function') return fsrsR(Math.max(0, (now - e.lr) / 864e5), e.s);
  const ivl = Math.max(1, e.interval || 1); return 1 / (1 + Math.max(0, now - e.due) / 864e5 / ivl);
}

// ── Cartes jumelles ──
// Une même expression peut exister sous deux écritures (« get hold of sb » dans le journal, « to get hold of sb »
// dans le paquet). Seule la carte principale est proposée ; la jumelle garde ses données mais ne sort plus.
const SRS_TWINS = {   // jumelles d'écriture trop différente pour être repérées seules
  'es:barriga': 'es:la barriga', 'en:bestow': 'en:to bestow',
  'es:hoy': 'es:hoy / hoy en día', 'es:hoy en día': 'es:hoy / hoy en día',   // ici c'est la carte double qui est déjà apprise
};
let _srsTwinCache = {}, _srsLow = null;
// Carte double « a / b » (despertar / despertarse) : masquée si chaque mot a déjà sa carte.
// En lingala « kotanga / tangi » (infinitif / radical) : masquée si l'infinitif a la sienne.
function srsSlashMain(lang, word) {
  const parts = word.split(' / ').map(s => s.trim().toLowerCase()); if(parts.length < 2) return null;
  const data = srsLoad(), keys = Object.keys(data);
  if(!_srsLow || _srsLow.n !== keys.length) { _srsLow = { n: keys.length, m: new Map() }; keys.forEach(k => { const l = k.toLowerCase(); if(!_srsLow.m.has(l)) _srsLow.m.set(l, k); }); }
  const own = parts.map(p => _srsLow.m.get(lang + ':' + p)), ok = lang === 'ln' && /^ko/.test(parts[0]) ? own[0] : own.every(Boolean) && own[0];
  return ok && !own.some(k => k && SRS_TWINS[k]) ? ok : null;
}
function srsTwinOf(key, lang, word) {
  if(!(key in _srsTwinCache)) {
    if(word.includes(' / ') && !SRS_TWINS[key]) { const m = srsSlashMain(lang, word); if(m) _srsTwinCache[key] = m; return m; }   // dépend des cartes présentes : seul un « oui » est gardé
    let main = SRS_TWINS[key] || null;
    if(!main) { const g = srsGetCardData(lang, word); if(g && g[lang] && g[lang] !== word) main = srsKey(lang, g[lang]); }
    _srsTwinCache[key] = main;
  }
  return _srsTwinCache[key];
}

// Carte masquée : sa principale existe et sort à sa place. Ni proposée, ni comptée comme « à faire ».
function srsHidden(key, c, data) { const t = srsTwinOf(key, c.lang, key.slice(key.indexOf(':') + 1)); return !!(t && (data || srsLoad())[t]); }
// Nombre de cartes de mots à faire aujourd'hui : le même calcul pour tous les compteurs de l'appli
function srsDueCount(lang) {
  const data = srsLoad(), now = Date.now(); let n = 0;
  for(const k in data) { const c = data[k]; if(c && c.lang === lang && c.reps && (srsIsIntraday(c) ? c.due <= now : srsIsDue(c)) && !srsHidden(k, c, data)) n++; }
  return n;
}

// ── Construction de la file de la session ──
function srsBuildQueue(lang, type) {
  const data = srsLoad(), now = Date.now(), filter = srsState.sessionFilter;
  const entries = Object.entries(data)
    .filter(([k, c]) => c.lang === lang && (!filter || filter.has(k)))
    .map(([k, c]) => ({ ...srsEnsureFsrs({ ...c }, now), key: k, word: k.split(':').slice(1).join(':') }));
  const learnNow = [], learnLater = [], reviews = [], news = [];
  entries.forEach(e => {
    if(!filter && srsHidden(e.key, e, data)) return;   // la carte principale s'en charge
    if(!e.reps) news.push(e);
    else if(srsIsIntraday(e)) (e.due <= now ? learnNow : learnLater).push(e);
    else if(srsIsDue(e)) reviews.push(e);
  });
  // Rattrapage : révisions dues avant aujourd'hui ; au-delà du seuil, plafond du jour et nouvelles en pause
  const sod = srsStartOfToday(), overdue = reviews.filter(e => e.due < sod).length;
  const catchup = !filter && srsCatchupActive(lang, overdue);
  let deferred = 0, cap = Infinity;
  if(catchup) {
    cap = Math.max(0, SRS_CATCHUP.perDay - srsReviewedToday(lang)) + (srsState._catchupExtra || 0);
    reviews.sort((x, y) => srsRecallNow(x, now) - srsRecallNow(y, now));
    if(reviews.length > cap) { deferred = reviews.length - cap; reviews.length = cap; }
  }
  // Conjugaison espagnole : ses cartes se mêlent aux mots (hors session filtrée)
  const cj = (lang === 'es' && !filter && typeof conjQueue === 'function') ? conjQueue(now) : null;
  if(cj) { learnNow.push(...cj.learnNow); learnLater.push(...cj.learnLater); }
  // Grammaire anglaise : même principe
  const gq = (lang === 'en' && !filter && typeof gramQueue === 'function') ? gramQueue(now) : null;
  if(gq) { learnNow.push(...gq.learnNow); learnLater.push(...gq.learnLater); }
  // Cartes en plus (production, écoute) : paquet à part, mêlées aux révisions
  const xq = (!filter && typeof xcQueue === 'function') ? xcQueue(lang, now) : null;
  if(xq) { learnNow.push(...xq.learnNow); learnLater.push(...xq.learnLater); }
  // Familles déjà vues aujourd'hui ou déjà présentes dans la file
  const start = srsStartOfToday();
  const fams = new Set(srsRevlogLoad().filter(r => r[1] >= start && r[0].startsWith(lang + ':')).map(r => srsFamilyKey(r[0].split(':').slice(1).join(':'))));
  [...learnNow, ...learnLater, ...reviews].forEach(e => fams.add(srsFamilyKey(e.word)));
  const smooth = filter || catchup ? { factor: 1 } : srsSmooth(lang);
  const rawLimit = filter ? Infinity : catchup ? 0 : Math.max(0, srsNewPerDay(lang) - srsIntroducedToday(lang));
  if(gq && smooth.factor === 0) gq.news = [];   // journée à venir trop chargée : pas de nouvelle grammaire non plus
  const baseLimit = smooth.factor === 1 || rawLimit === Infinity ? rawLimit : Math.ceil(rawLimit * smooth.factor);
  const limit = baseLimit + (srsState._extraNew || 0);
  const picked = []; let buried = 0, persoPicked = 0;
  // tes mots Perso d'abord (au plus les deux tiers des nouvelles du jour), puis le paquet général
  const po = srsPersoOrder(lang), perso = [], others = [];
  news.forEach(e => (!filter && po.has(e.key) ? perso : others).push(e));
  perso.sort((x, y) => po.get(x.key) - po.get(y.key));
  const persoCap = limit === Infinity ? Infinity : Math.ceil(limit * SRS_PERSO_SHARE);
  const take = (list, max) => { for(const e of list) {
    if(picked.length >= limit || max <= 0) break;
    const f = srsFamilyKey(e.word);
    if(fams.has(f)) { buried++; continue; }
    fams.add(f); picked.push(e); max--; if(list === perso) persoPicked++;
  } };
  take(perso, persoCap);
  take(shuffle(others), Infinity);
  if(picked.length < limit) take(perso.filter(e => !picked.includes(e)), Infinity);   // paquet général épuisé : on complète avec tes mots
  for(let i = picked.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [picked[i], picked[j]] = [picked[j], picked[i]]; }
  // les nouvelles cartes de conjugaison passent en tête, pour arriver dès le début de la séance
  for(const q of [cj, gq]) if(q) { reviews.push(...q.reviews); if(!catchup) picked.unshift(...q.news); }
  if(xq) reviews.push(...xq.reviews, ...(catchup ? [] : xq.news));
  // Nouvelles cartes réparties régulièrement entre les révisions
  const rev = catchup ? reviews : shuffle(reviews), mixed = [], total = rev.length + picked.length;
  const step = picked.length ? total / picked.length : Infinity;
  let ni = 0, ri = 0;
  for(let i = 0; i < total; i++) {
    const wantNew = ni < picked.length && (ri >= rev.length || i >= Math.floor(ni * step + step / 2));
    mixed.push(wantNew ? picked[ni++] : rev[ri++]);
  }
  learnNow.sort((a, b) => a.due - b.due);
  learnLater.sort((a, b) => a.due - b.due);
  let queue = [...learnNow, ...mixed], later = learnLater;
  // Filtre par type (js/srs-types.js) : quels types ont encore des cartes, puis tri de la file
  const waiting = [...queue, ...learnLater], laterN = learnLater.length;
  srsState.typeCount = { all: waiting.length };
  for(const t in SRS_TYPES) srsState.typeCount[t] = waiting.filter(srsTypeOk(t, lang)).length;
  if(type) { const ok = srsTypeOk(type, lang); queue = queue.filter(ok); later = learnLater.filter(ok); }
  // Rien d'autre à faire : on peut avancer une carte en apprentissage (≤ 20 min, comme Anki)
  if(!queue.length && later.length && later[0].due <= now + srsMinMs(SRS_CFG.learnAheadMin)) queue = [later.shift()];
  // Conjugaison et grammaire : la prochaine carte arrive dans les trois premières, pas au bout de la séance
  if(cj || gq) { const sk = srsState.skipped || [], ci = queue.findIndex(e => (e.conj || e.gram) && !sk.includes(e.key)); if(ci > 2) queue.splice(2, 0, queue.splice(ci, 1)[0]); }
  queue = srsSkipLast(queue);   // cartes repoussées avec « Autre carte »
  // Carte à garder en tête : après une annulation, ou carte affichée pendant un rafraîchissement
  const keep = srsState.forceKey || (!srsState.justGraded && srsState.currentCard && srsState.currentCard.key);
  if(keep) {
    const i = queue.findIndex(e => e.key === keep);
    if(i > 0) queue.unshift(queue.splice(i, 1)[0]);
    else if(i < 0 && srsState.forceKey) { const e = entries.find(x => x.key === keep) || (srsDeckOf(keep) && srsDeckOf(keep).entry(keep)); if(e) queue.unshift(e); }
  }
  srsState.forceKey = null; srsState.justGraded = false;
  srsState.learnLater = later;
  srsState.counts = {
    newC: picked.length,
    dueC: learnNow.length + reviews.length + laterN,
    learnC: learnNow.length + laterN,
    buried, newLeft: Math.max(0, news.length - picked.length - buried),
    mastered: entries.filter(e => e.reps > 0 && e.interval >= 21).length,   // même règle que le plan C1
    leeches: entries.filter(e => e.leech).length,
    conjWaiting: cj ? cj.waiting : 0,
    extraWaiting: xq ? xq.waiting : 0,
    overdue, catchup, deferred, persoPicked, persoLeft: perso.length - persoPicked,
    smooth: smooth.factor < 1 ? { ...smooth, from: rawLimit, to: baseLimit } : null,
  };
  return queue;
}

function srsGetDue(lang) { return srsBuildQueue(lang); }
function srsStats(lang) { srsBuildQueue(lang); return srsState.counts; }

function srsRefresh() {
  try {
  if(srsState.wakeTimer) { clearTimeout(srsState.wakeTimer); srsState.wakeTimer = null; }
  srsState.queue = srsBuildQueue(srsState.lang, srsState.typeFilter);
  if(srsState.typeFilter && !srsState.typeCount.all) srsState.typeFilter = null;   // toute la séance est finie
  srsRenderTypes();
  const st = srsState.counts;
  document.getElementById('srs-new-count').textContent = st.newC;
  document.getElementById('srs-due-count').textContent = st.dueC;
  document.getElementById('srs-mastered-count').textContent = st.mastered;
  const npd = document.getElementById('srs-npd-value'); if(npd) npd.textContent = srsNewPerDay(srsState.lang);
  const capEl = document.getElementById('srs-cap-value'); if(capEl) capEl.textContent = srsSmoothCap() || 'off';
  const npdL = document.getElementById('srs-npd-label'); if(npdL) npdL.textContent = 'Nouvelles / jour ' + ({ es: '🇪🇸', en: '🇬🇧', ln: '🇨🇩' }[srsState.lang] || '');
  const npdHint = document.getElementById('srs-npd-hint');
  if(npdHint) {
    const bits = [];
    if(st.catchup) bits.push('nouvelles en pause pendant le rattrapage');
    if(st.smooth) { const dn = new Date(dayAdd(srsStartOfToday(), st.smooth.day + 1)).toLocaleDateString('fr-FR', { weekday: 'long' }); bits.push(`📉 lissage : ${st.smooth.peak} cartes prévues ${dn} (max ${st.smooth.cap}), nouvelles ${st.smooth.from} → ${st.smooth.to}`); }
    if(st.persoPicked) bits.push(`dont ${st.persoPicked} de tes mots Perso`);
    if(st.buried) bits.push(`${st.buried} reportée${st.buried > 1 ? 's' : ''} à demain (même famille)`);
    if(st.newLeft && !srsState.sessionFilter) bits.push(`${st.newLeft} en attente`);
    npdHint.textContent = bits.join(' · ');
  }
  srsCatchupBanner(st);
  srsUpdateUndoBtn();
  if(typeof conjUpdateRow === 'function') conjUpdateRow();
  if(typeof gramUpdateRow === 'function') gramUpdateRow();
  if(typeof xcUpdateRows === 'function') xcUpdateRows();
  if(typeof lzUpdateBtn === 'function') lzUpdateBtn();
  if(typeof cfUpdateBtn === 'function') cfUpdateBtn();
  if(typeof mixCheck === 'function') mixCheck();

  const badge = document.getElementById('srs-filter-badge');
  if(srsState.sessionFilter) {
    badge.style.display = 'flex';
    document.getElementById('srs-filter-label').textContent = srsState.sessionFilterLabel || 'session';
  } else badge.style.display = 'none';

  const learnLeft = srsState.learnLater.length;
  document.getElementById('srs-counter').textContent = srsState.queue.length > 0
    ? `${srsState.queue.length + learnLeft} à réviser`
    : (learnLeft ? `⏳ ${learnLeft} en apprentissage` : '✓ À jour');

  if(srsState.queue.length === 0) {
    const emptyTitle = document.getElementById('srs-empty-title'), emptyDesc = document.getElementById('srs-empty-desc');
    const addBtn = document.getElementById('srs-empty-add'), type = SRS_TYPES[srsState.typeFilter];
    srsEmptySecond(type ? '🃏 Voir toutes les cartes' : null, () => srsSetType(''));
    if(learnLeft) {
      // Des cartes en apprentissage reviennent dans quelques minutes : on attend puis on relance tout seul
      const next = srsState.learnLater[0].due;
      emptyTitle.textContent = '⏳ Petite pause';
      emptyDesc.innerHTML = `<strong style="color:var(--accent2)">${learnLeft}</strong> carte${learnLeft > 1 ? 's' : ''} en apprentissage reviennent dans <strong>${srsFormatDelay(next - Date.now())}</strong>.<br>C'est voulu : revoir un mot quelques minutes plus tard le fixe bien mieux.<br><br><span style="font-size:.8rem;opacity:.8">La session reprend toute seule.</span>`;
      addBtn.textContent = '⏩ Revoir maintenant';
      addBtn.onclick = () => { srsState.forceKey = srsState.learnLater[0].key; srsRefresh(); };
      const wait = Math.max(500, next - srsMinMs(SRS_CFG.learnAheadMin) - Date.now());
      srsState.wakeTimer = setTimeout(() => { if(document.getElementById('screen-srs').classList.contains('active')) srsRefresh(); }, Math.min(wait, 2147483000));
    } else if(type) {
      const more = srsState.typeFilter === 'new' && !st.catchup ? st.newLeft + st.buried : 0;
      emptyTitle.textContent = `${type.icon} Plus de cartes « ${type.name} »`;
      emptyDesc.innerHTML = more ? `Tu as vu les nouvelles cartes prévues aujourd'hui. <strong style="color:var(--accent2)">${more}</strong> autre${more > 1 ? 's' : ''} t'attend${more > 1 ? 'ent' : ''} les prochains jours.` : 'Il te reste d\'autres types de cartes à réviser.';
      if(srsState.typeFilter === 'new' && st.learnC) emptyDesc.innerHTML += `<br><br>⏳ ${st.learnC} carte${st.learnC > 1 ? 's' : ''} que tu viens de commencer t'attend${st.learnC > 1 ? 'ent' : ''} dans « À revoir ».`;
      addBtn.textContent = more ? '🔓 Réviser +10 nouvelles' : '🃏 Voir toutes les cartes';
      addBtn.onclick = more ? () => srsUnlockMore(10) : () => srsSetType('');
      if(!more) srsEmptySecond(null);
    } else if(st.catchup && st.deferred > 0) {
      emptyTitle.textContent = '🛟 Rattrapage du jour terminé';
      emptyDesc.innerHTML = `Bravo : les cartes les plus oubliées sont revues.<br>Il reste <strong style="color:var(--accent2)">${st.deferred}</strong> carte${st.deferred > 1 ? 's' : ''} en retard : elles reviennent demain, les plus oubliées d'abord.<br><br><span style="font-size:.8rem;opacity:.85">Tu as encore du temps ? Continue par petits paquets.</span>`;
      addBtn.textContent = '➕ Continuer : 20 cartes de plus';
      addBtn.onclick = () => { srsState._catchupExtra = (srsState._catchupExtra || 0) + 20; srsRefresh(); };
      const b20 = document.getElementById('srs-empty-add20'); if(b20) b20.style.display = 'none';
    } else {
      const data = srsLoad(), now = Date.now(), filter = srsState.sessionFilter;
      const upcoming = Object.entries(data)
        .filter(([k, c]) => c.lang === srsState.lang && c.due > now && c.reps > 0 && (filter ? filter.has(k) : !srsHidden(k, c, data)))
        .map(([k, c]) => c.due).sort((a, b) => a - b);
      const nextHint = upcoming.length > 0
        ? `⏰ Prochaine révision ${srsFormatDueDate(upcoming[0])} · <strong style="color:var(--accent2)">${upcoming.length}</strong> carte${upcoming.length > 1 ? 's' : ''} planifiée${upcoming.length > 1 ? 's' : ''}`
        : '';
      const limitHint = (st.newLeft || st.buried) && !filter
        ? `<br><br><span style="font-size:.8rem;opacity:.85">🆕 Limite du jour atteinte (${srsNewPerDay(srsState.lang)} nouvelles cartes). ${st.newLeft + st.buried} nouvelle${st.newLeft + st.buried > 1 ? 's' : ''} t'attendent demain.</span>`
        : '';
      if(filter) {
        emptyTitle.textContent = '✓ Session à jour !';
        emptyDesc.innerHTML = `Tu as révisé tous les mots dus du ${srsState.sessionFilterLabel}.${nextHint ? '<br><br>' + nextHint : ''}`;
        addBtn.textContent = '🌍 Voir tout le SRS';
        addBtn.onclick = () => srsClearFilter();
      } else {
        emptyTitle.textContent = 'Aucune carte à réviser !';
        emptyDesc.innerHTML = `Tu es à jour.${nextHint ? '<br><br>' + nextHint : '<br>Reviens plus tard ou ajoute de nouveaux mots.'}${limitHint}`;
        if(st.newLeft + st.buried > 0) {
          // There are new cards waiting behind the daily limit — show unlock buttons
          addBtn.textContent = '🔓 Réviser +10 nouvelles';
          addBtn.onclick = () => srsUnlockMore(10);
          // Add a second button for +20
          let btn20 = document.getElementById('srs-empty-add20');
          if(!btn20) {
            btn20 = document.createElement('button');
            btn20.id = 'srs-empty-add20';
            btn20.className = addBtn.className;
            btn20.className = 'btn fx-btn';
            addBtn.parentNode.insertBefore(btn20, addBtn.nextSibling);
          }
          btn20.style.display = '';
          btn20.textContent = '🔓 Réviser +20 nouvelles';
          btn20.onclick = () => srsUnlockMore(20);
        } else {
          addBtn.textContent = '+ Ajouter 10 mots';
          addBtn.onclick = () => srsAddNew();
          const btn20 = document.getElementById('srs-empty-add20');
          if(btn20) btn20.style.display = 'none';
        }
      }
    }
    document.getElementById('srs-empty').style.display = 'block';
    document.getElementById('srs-active').style.display = 'none';
    // ── CRITICAL: flush SRS progress when queue is empty (session done) ──
    if(typeof syncCriticalFlush === 'function') syncCriticalFlush();
    return;
  }
  document.getElementById('srs-empty').style.display = 'none';
  document.getElementById('srs-active').style.display = 'block';
  srsRenderStack();
  } catch(e) {
    console.error('[SRS] FATAL srsRefresh error:', e);
    // Show error to user instead of blank screen
    const stack = document.getElementById('srs-stack');
    if(stack) stack.innerHTML = '<div style="padding:2rem;text-align:center;color:#ffa"><div style="font-size:1.5rem">⚠️</div><div style="margin-top:.5rem;font-size:.9rem">Erreur SRS</div><div style="margin-top:.3rem;font-size:.75rem;opacity:.7">' + ((e && e.message) || '') + '</div><div style="margin-top:1rem;font-size:.8rem">Recharge l\'app (↻) pour réessayer</div></div>';
    document.getElementById('srs-empty').style.display = 'none';
    document.getElementById('srs-active').style.display = 'block';
  }
}

function srsGrade(grade) {
  if(!srsState.revealed || !srsState.currentCard) return;
  const key = srsState.currentCard.key;
  const deck = srsDeckOf(key);
  if(deck && srsState.conjGood === false && grade >= 2) return;   // réponse fausse : ni « Bien » ni « Facile »
  const data = deck ? deck.load() : srsLoad();
  const existed = !!data[key];
  if(deck && !existed) data[key] = deck.rec(key);
  const card = data[key];
  if(!card) return;
  const prev = existed ? JSON.parse(JSON.stringify(card)) : null;
  srsEnsureFsrs(card);
  const type = !card.reps ? 0 : card.st === 'learning' ? 1 : card.st === 'relearning' ? 3 : 2;
  const wasLeech = !!card.leech, stage = deck && deck.flag === 'conj' ? conjStageRaw() : undefined;
  let paused = 0;
  srsUpdate(card, grade, key);
  if(srsState.skipped) srsState.skipped = srsState.skipped.filter(k => k !== key);
  if(deck) { if(deck.turn) { if(grade > 0) card.p = (card.p || 0) + 1; delete card.pri; } }
  else paused = lzPauseCheck(key, card, grade);   // 4 échecs en deux semaines : la carte fait une pause (js/leech.js)
  if(deck) deck.save(data); else srsSave(data);
  const log = srsRevlogLoad();
  log.push([key, Date.now(), grade, type, card.interval || 0, srsState.shownAt ? Math.min(60000, Date.now() - srsState.shownAt) : 0]);
  srsRevlogSave(log);
  srsState.undo.push({ key, prev, logLen: log.length - 1, stage });
  if(deck && deck.flag === 'conj') conjStageCheck();
  if(srsState.undo.length > 30) srsState.undo.shift();
  if(paused) { showToast(`🧗 « ${srsState.currentCard.word} » bloque : pause de ${paused} jours. Elle t'attend dans l'atelier, avec une autre phrase.`, 'wrong-toast'); haptic('error'); }
  else if(grade === 0 && card.leech && (!wasLeech || (card.lapses - SRS_CFG.leechThreshold) % 4 === 0)) {
    showToast(`🩸 « ${srsState.currentCard.word} » est une sangsue : invente-toi une image mentale`, 'wrong-toast');
    haptic('error');
  }
  srsState.justGraded = true;
  const top = document.querySelector('.srs-card.top');
  if(top) { top.classList.remove('fx-flip', 'fx-pop', 'fx-rise'); top.classList.add('swipe-out', grade === 0 ? 'swipe-left' : 'swipe-right'); }
  document.getElementById('srs-grade-area').classList.add('fx-leave');
  srsState.sessionDone = (srsState.sessionDone || 0) + 1;
  if(typeof mixOnGrade === 'function') mixOnGrade(srsState.lang);
  if(typeof badgeSoon === 'function') badgeSoon();
  srsState.fxRise = true;
  addXP(grade === 0 ? 2 : grade * 5);
  setTimeout(() => { document.getElementById('srs-grade-area').classList.remove('fx-leave'); srsRefresh(); }, 320);
}

// ── Annuler la dernière réponse (Ctrl+Z / Z, comme Anki) ──
function srsUndo() {
  const u = srsState.undo.pop();
  if(!u) return;
  const deck = srsDeckOf(u.key), data = deck ? deck.load() : srsLoad();
  if(u.prev) data[u.key] = u.prev; else delete data[u.key];
  if(deck) deck.save(data); else srsSave(data);
  if(u.stage !== undefined) conjStageRestore(u.stage);
  const log = srsRevlogLoad();
  if(log.length > u.logLen) { log.length = u.logLen; srsRevlogSave(log); }
  // la carte réapparaît, sauf si on a changé de langue entre-temps (elle attend alors dans sa langue)
  const e = deck && deck.entry(u.key); srsState.forceKey = (deck ? e && e.lang : u.key.split(':')[0]) === srsState.lang ? u.key : null;
  srsState.sessionDone = Math.max(0, (srsState.sessionDone || 0) - 1);
  showToast('↶ Dernière réponse annulée', 'correct-toast');
  haptic('light');
  srsRefresh();
}
function srsUpdateUndoBtn() {
  const b = document.getElementById('srs-undo-btn');
  if(b) b.style.display = srsState.undo.length ? 'inline-flex' : 'none';
}

// ── Raccourcis clavier (ordinateur) : Espace = révéler · 1-4 = noter · A = autre carte · Z = annuler ──
document.addEventListener('keydown', e => {
  const scr = document.getElementById('screen-srs');
  if(!scr || !scr.classList.contains('active')) return;
  if(e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if((e.key === 'z' || e.key === 'Z') && !e.altKey) { e.preventDefault(); srsUndo(); return; }
  if(e.ctrlKey || e.metaKey || e.altKey) return;
  if(e.key === 'a' || e.key === 'A') { e.preventDefault(); srsSkip(); return; }
  if((e.key === ' ' || e.key === 'Enter') && !srsState.revealed) { e.preventDefault(); srsReveal(); return; }
  if(srsState.revealed && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); srsGrade(parseInt(e.key, 10) - 1); }
});

// ── Migration unique SM-2 → FSRS, avec copie de sécurité ──
function srsMigrateAllToFsrs() {
  const now = Date.now();
  [['srs_data', true], ['pron_srs', false], ['grammar_srs', false]].forEach(([name]) => {
    let data;
    try { data = JSON.parse(localStorage.getItem(name) || '{}'); } catch(e) { return; }
    const todo = Object.values(data).filter(c => c && !c.st);
    if(!todo.length) return;
    if(!localStorage.getItem(name + '_backup_sm2')) localStorage.setItem(name + '_backup_sm2', JSON.stringify(data));
    todo.forEach(c => srsEnsureFsrs(c, now));
    localStorage.setItem(name, JSON.stringify(data));
    console.log(`[Aprende] ${name} : ${todo.length} cartes migrées vers FSRS (copie : ${name}_backup_sm2)`);
  });
}

// Bandeau du mode rattrapage (écran Révision)
function srsCatchupBanner(st) {
  const el = document.getElementById('srs-catchup'); if(!el) return;
  const lang = srsState.lang;
  if(srsState.sessionFilter || !st) { el.hidden = true; el.innerHTML = ''; return; }
  if(st.catchup) {
    const left = st.overdue, days = Math.max(1, Math.ceil(left / SRS_CATCHUP.perDay));
    el.className = 'fx-catchup on';
    el.innerHTML = `<div class="fx-catchup-t">🛟 Mode rattrapage</div>
      <div class="fx-catchup-d"><strong>${left}</strong> carte${left > 1 ? 's' : ''} en retard · <strong>${SRS_CATCHUP.perDay}</strong> par jour, les plus oubliées d'abord · nouvelles cartes en pause · environ <strong>${days}</strong> jour${days > 1 ? 's' : ''}</div>
      <button class="fx-catchup-b" onclick="srsCatchupSet('${lang}', false)">Désactiver</button>`;
    el.hidden = false;
  } else if(srsCatchupState(lang) === 'off' && st.overdue > SRS_CATCHUP.on) {
    el.className = 'fx-catchup';
    el.innerHTML = `<div class="fx-catchup-d">🛟 <strong>${st.overdue}</strong> cartes en retard.</div><button class="fx-catchup-b" onclick="srsCatchupSet('${lang}', true)">Activer le rattrapage</button>`;
    el.hidden = false;
  } else { el.hidden = true; el.innerHTML = ''; el.className = 'fx-catchup'; }
}
