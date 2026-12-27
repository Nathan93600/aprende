// ¡Aprende! — js/desktop.js : Version ordinateur (écran de 1024 px ou plus)
// ═══════════════════════════════════════════════
// Une fenêtre posée sur le décor : langues · menu · contenu · profil. Styles : desktop.css. Mêmes couleurs et mêmes contours que sur téléphone.
// Chaque écran existant devient la zone centrale et défile seul ; rien n'est dupliqué, sauf l'accueil (dkHome).
// body.dk : version ordinateur · body.dk-side : panneau de droite · body.dk-top : barre de recherche
// ═══════════════════════════════════════════════
const DK_MQ = window.matchMedia('(min-width: 1024px)');
const DK_LANGS = { es: ['🇪🇸', 'Espagnol'], ln: ['🇨🇩', 'Lingala'], en: ['🇺🇸', 'Anglais'] };
// écrans avec la recherche et le profil ; les autres prennent toute la place pour travailler
const DK_HOME_SCREENS = ['lang-select', 'screen-path', 'home', 'home-ln', 'home-en', 'screen-stories', 'screen-oral-texts', 'screen-journal'];
const DK_NAV = [
  ['home', '🏠', 'Accueil', () => showScreen('lang-select'), ['lang-select']],
  ['path', '🗺️', 'Parcours', l => openPath(l), ['screen-path', 'screen-lesson']],
  ['srs', '🧠', 'Réviser', l => openSRS(l), ['screen-srs']],
  ['games', '🎮', 'Jeux', () => tabGo('games'), null],
  ['stories', '📖', 'Stories', l => openStories(l), ['screen-stories', 'screen-story-play']],
  ['pron', '🎤', 'Prononciation', () => openPronSRS(), ['screen-pron', 'screen-accent'], 'en'],
  ['oral', '🗣️', 'Textes oraux', () => openOralTexts(), ['screen-oral-texts'], 'en'],
  ['stats', '📊', 'Statistiques', l => openStats(l), ['screen-stats']],
  ['hero', '⚔️', 'Héros', () => openHero(), ['screen-hero']],
  ['shop', '🏪', 'Boutique', () => openShop(), ['screen-shop']]
];
const DK_MORE = [['📆', 'Par jour', l => openByDay(l)], ['🔀', 'Session rapide', l => openShuffle(l)], ['📅', 'Journal', l => openJournal(l)], ['📘', 'Grammaire', () => openGrammarJournal()], ['🃏', 'Flashcards', l => openFCSwipe(l)], ['🏅', 'Badges', () => openBadges()]];
let _dkScreen = 'lang-select', _dkT = 0, _dkIdx = null, _dkHits = [];

function dkWanted() { try { return DK_MQ.matches && localStorage.getItem('desktop_off') !== '1'; } catch(e) { return DK_MQ.matches; } }
function dkOn() { return document.body.classList.contains('dk'); }
function dkLang() { return currentLang || 'es'; }
function dkPane() { return dkOn() ? document.querySelector('.screen.active') : null; }
function dkSetOff(off) { try { localStorage.setItem('desktop_off', off ? '1' : '0'); } catch(e) {} dkApply(); }
function dkApply() {
  const on = dkWanted(); document.body.classList.toggle('dk', on);
  if(on) { dkBuild(); dkPlace(); dkPaint(true); } else document.body.classList.remove('dk-side', 'dk-top');
  crsTheme(_dkScreen === 'lang-select' && !on ? 'hub' : currentLang);
}
function dkPlace() {
  const main = DK_HOME_SCREENS.includes(_dkScreen);
  document.body.classList.toggle('dk-side', main && window.innerWidth >= 1180); document.body.classList.toggle('dk-top', main);
}
// Le menu reste visible pendant une leçon : on propose la reprise avant de partir, comme avec le bouton ✕
function dkLeave() {
  if(_dkScreen === 'screen-lesson' && crs && !crs.finished) {
    if(crs.i > 0) { crsSaveResume(); if(!confirm(crsP('quit') + ' Tu pourras reprendre là où tu en étais.')) { crsClearResume(); return false; } }
    crs = null;
  }
  if(_dkScreen === 'screen-story-play') story = null;
  if(['screen-lesson', 'screen-story-play'].includes(_dkScreen)) { dgEndSession(); try { speechSynthesis.cancel(); } catch(e) {} }
  stopSpeed(); return true;
}
function dkGo(k) { if(!dkLeave()) return; const it = DK_NAV.find(x => x[0] === k); if(it) it[3](dkLang()); }
function dkMore(i) { if(dkLeave()) DK_MORE[i][2](dkLang()); }
// Changer de langue garde la rubrique ouverte quand elle existe dans l'autre langue
function dkPick(l) {
  if(!dkLeave()) return;
  currentLang = l; const s = _dkScreen, k = (DK_NAV.find(x => x[4] && x[4].includes(s)) || [])[0];
  if(s === 'lang-select') { crsTheme(l); showScreen('lang-select'); }
  else if(['srs', 'stories', 'stats'].includes(k)) dkGo(k);
  else if(['home', 'home-ln', 'home-en'].includes(s)) tabGo('games');
  else openPath(l);
}

function dkPickTo(l) { currentLang = l; openSRS(l); }

// ── Données ──
function dkQueue(l) { try { return srsBuildQueue(l).length; } catch(e) { return 0; } }
function dkAgo(t) { const m = Math.round((Date.now() - t) / 60000); return m < 2 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; }
function dkRecent(n) {   // derniers mots révisés, sans doublon
  const L = srsRevlogLoad(), out = [], seen = new Set();
  for(let i = L.length - 1; i >= 0 && out.length < n && i > L.length - 400; i--) { const m = /^(es|en|ln):(.+)$/.exec(L[i][0]); if(!m || seen.has(L[i][0])) continue; seen.add(L[i][0]); out.push({ l: m[1], w: m[2], t: L[i][1], g: L[i][2] }); }
  return out;
}
function dkDays(n) { const end = dayAdd(dayStart(), 1), a = Array(n).fill(0), from = dayAdd(end, -n), L = srsRevlogLoad(); for(let i = L.length - 1; i >= 0 && L[i][1] >= from; i--) { const d = n - 1 - dayDiff(L[i][1], end - 1); if(d >= 0 && d < n) a[d]++; } return a; }
function dkPace() { const L = srsRevlogLoad().slice(-300); return L.length ? L.reduce((s, r) => s + Math.min(r[5] || 0, 30000), 0) / L.length : 6000; }

// ── Construction (une seule fois) ──
function dkBuild() {
  if(document.getElementById('dk-rail')) return;
  const add = (tag, id, html, label) => { const e = document.createElement(tag); e.id = id; e.innerHTML = html; if(label) e.setAttribute('aria-label', label); document.body.appendChild(e); return e; };
  add('div', 'dk-frame', '');
  // la courbe : l'encoche glisse jusqu'à la langue choisie
  add('nav', 'dk-rail', `<svg id="dk-notch" viewBox="0 0 77 124" aria-hidden="true"><path class="f" d="M72.75,0 C72.75,36 12,24 12,62 C12,100 72.75,88 72.75,124 L77,124 L77,0 Z"/><path class="s" d="M72.75,0 C72.75,36 12,24 12,62 C12,100 72.75,88 72.75,124"/></svg>
    <div id="dk-logo" aria-hidden="true">¡A!</div>${Object.keys(DK_LANGS).map(l => `<button type="button" class="dk-l" data-l="${l}" onclick="dkPick('${l}')" aria-label="${DK_LANGS[l][1]}" title="${DK_LANGS[l][1]}"><span>${DK_LANGS[l][0]}</span><i hidden></i></button>`).join('')}
    <button type="button" class="dk-l dk-plus" onclick="pwOpen()" aria-label="Noter un mot" title="Noter un mot"><span>＋</span><i hidden></i></button>`, 'Langues');
  add('nav', 'dk-nav', `<div id="dk-title"></div><div id="dk-items"></div><div id="dk-wave"></div><div id="dk-user"></div>`, 'Menu');
  add('div', 'dk-search', `<label><span aria-hidden="true">🔍</span><input id="dk-q" type="search" placeholder="Chercher un mot" autocomplete="off" spellcheck="false" aria-label="Chercher un mot dans les trois langues"><kbd>/</kbd></label><div id="dk-res" role="listbox" hidden></div>`);
  add('aside', 'dk-panel', '', 'Profil');
  const q = document.getElementById('dk-q');
  q.addEventListener('input', dkSearch); q.addEventListener('focus', () => { if(q.value) dkSearch(); });
  q.addEventListener('keydown', e => {
    const rows = [...document.querySelectorAll('#dk-res button')], i = rows.findIndex(r => r.classList.contains('on'));
    if(e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if(!rows.length) return; const n = (i + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; rows.forEach((r, k) => r.classList.toggle('on', k === n)); rows[n].scrollIntoView({ block: 'nearest' }); }
    else if(e.key === 'Enter') { e.preventDefault(); (rows[Math.max(0, i)] || { click() {} }).click(); }
    else if(e.key === 'Escape') { e.stopPropagation(); q.value = ''; dkSearch(); q.blur(); }
  });
  document.addEventListener('click', e => { if(!e.target.closest('#dk-search')) document.getElementById('dk-res').hidden = true; });
  document.addEventListener('keydown', e => {
    if(!document.body.classList.contains('dk-top') || /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) return;
    if((e.key === '/' && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); q.focus(); q.select(); }
  });
}

// ── Recherche dans les trois langues ──
function dkIndex() {
  if(_dkIdx) return _dkIdx; const out = [], seen = new Set(), add = (l, w, fr) => { const k = l + ':' + crsFbNorm(w || ''); if(!w || !fr || seen.has(k)) return; seen.add(k); out.push({ l, w, fr, n: srsNorm(w), f: srsNorm(String(fr).split('·')[0]) }); };
  for(const l of ['en', 'es', 'ln']) { ((COURSES[l] || {}).units || []).forEach(u => u.w.forEach(w => add(l, w[0], w[1]))); getDeckForLang(l).forEach(c => add(l, c[l], c.fr)); }
  return (_dkIdx = out);
}
function dkSearch() {
  const q = srsNorm(document.getElementById('dk-q').value), box = document.getElementById('dk-res'); if(q.length < 2) { box.hidden = true; box.innerHTML = ''; return; }
  const sc = x => x.n === q ? 0 : x.f === q ? 1 : x.n.startsWith(q) ? 2 : x.f.startsWith(q) ? 3 : (' ' + x.n).includes(' ' + q) ? 4 : (' ' + x.f).includes(' ' + q) ? 5 : x.n.includes(q) || x.f.includes(q) ? 6 : 9;
  _dkHits = dkIndex().map(x => [sc(x), x]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].w.length - b[1].w.length).slice(0, 9).map(x => x[1]);
  box.innerHTML = _dkHits.length ? _dkHits.map((x, i) => `<button type="button" role="option" class="${i ? '' : 'on'}" onclick="dkOpenHit(${i})"><span>${DK_LANGS[x.l][0]}</span><b>${crsEsc(x.w)}</b><em>${crsEsc(String(x.fr).split('·')[0])}</em></button>`).join('') : '<p>Aucun mot trouvé. Le bouton ＋ à gauche permet de le noter pour vendredi.</p>';
  box.hidden = false;
}
function dkOpenHit(i) { const x = _dkHits[i]; const q = document.getElementById('dk-q'); q.value = ''; q.blur(); document.getElementById('dk-res').hidden = true; if(x) dkWord(x.l, x.w, x.fr); }
function dkWord(l, w, fr) {
  if(ficheFind(l, w)) return openFiche(l, w);
  crsModal(`<div class="cm-t">${DK_LANGS[l][0]} ${crsEsc(w)}</div><div class="cm-s">${crsEsc(fr || (srsLoad()[l + ':' + w] || {}).fr || '')}</div><button class="gbtn ghost" onclick="crsCloseModal()">Fermer</button>`);
}

// ── Affichage ──
function dkPaint(now) { if(!dkOn()) return; clearTimeout(_dkT); if(!now) { _dkT = setTimeout(() => dkPaint(true), 120); return; } try { dkPaintNow(); } catch(e) { console.warn('[Aprende] version ordinateur', e); } }
function dkPaintNow() {
  const l = dkLang(), $ = id => document.getElementById(id), due = { es: srsDueCount('es'), ln: srsDueCount('ln'), en: srsDueCount('en') }, ks = Object.keys(DK_LANGS);
  $('dk-rail').style.setProperty('--at', ks.indexOf(l));
  document.querySelectorAll('.dk-l[data-l]').forEach(b => { const k = b.dataset.l, i = b.querySelector('i'); b.classList.toggle('on', k === l); b.setAttribute('aria-current', k === l); i.hidden = !due[k]; i.textContent = due[k] > 99 ? '99+' : due[k]; });
  { const n = pwLoad().length, i = document.querySelector('.dk-plus i'); i.hidden = !n; i.textContent = n; }
  $('dk-title').innerHTML = `<b>${DK_LANGS[l][1]}</b><span>Objectif ${crsEsc(CRS_META[l].target || '')}</span>`;
  const cur = (DK_NAV.find(x => x[4] && x[4].includes(_dkScreen)) || [])[0] || (/^home|flashcard|qcm|typing|speed|survival|conj|wordle|anagramme|quisuisje|blitz|chaine|native|palette|mindmap|color|aura|image|calendrier|results/.test(_dkScreen) ? 'games' : '');
  const more = $('dk-items').querySelector('details'), open = more && more.open;
  $('dk-items').innerHTML = DK_NAV.filter(x => !x[5] || x[5] === l).map(x => `<button type="button" class="${x[0] === cur ? 'on' : ''}" ${x[0] === cur ? 'aria-current="page"' : ''} onclick="dkGo('${x[0]}')"><span>${x[1]}</span>${x[2]}${x[0] === 'srs' && due[l] ? `<i>${due[l]}</i>` : ''}</button>`).join('')
    + `<details${open ? ' open' : ''}><summary><span>⋯</span>Plus</summary>${DK_MORE.map((m, i) => `<button type="button" onclick="dkMore(${i})"><span>${m[0]}</span>${m[1]}</button>`).join('')}</details>`;
  const D = dkDays(28), mx = Math.max(1, ...D), tot = D.reduce((a, b) => a + b, 0);
  $('dk-wave').innerHTML = `<div role="img" aria-label="${tot} révisions en 28 jours">${D.map((n, i) => `<i class="${i === 27 ? 'now' : ''}" style="height:${Math.max(5, Math.round(100 * Math.sqrt(n / mx)))}%" title="${i === 27 ? 'Aujourd\'hui' : i === 26 ? 'Hier' : 'Il y a ' + (27 - i) + ' jours'} : ${n} révision${n > 1 ? 's' : ''}"></i>`).join('')}</div><span>${tot.toLocaleString('fr-FR')} révisions en 28 jours</span>`;
  const snd = typeof SFX !== 'undefined' && SFX.sfxEnabled(), dark = document.body.classList.contains('dark');
  $('dk-user').innerHTML = rpg ? `<button type="button" class="dk-me" onclick="dkGo('hero')"><span class="dk-hex s"><b>${rpgAvatar()}</b></span><span><b>Niv. ${rpg.lvl}</b><em>🔥 ${rpg.streak} j</em></span></button><button type="button" class="dk-ic" onclick="toggleSfxBtn();dkPaint(true)" aria-label="${snd ? 'Couper' : 'Activer'} les sons" title="${snd ? 'Couper' : 'Activer'} les sons">${snd ? '🔊' : '🔇'}</button><button type="button" class="dk-ic" onclick="dkTheme()" aria-label="Passer en mode ${dark ? 'clair' : 'sombre'}" title="Passer en mode ${dark ? 'clair' : 'sombre'}">${dark ? '☀️' : '🌙'}</button>` : '';
  if(document.body.classList.contains('dk-side')) dkPanel(due);
  if(_dkScreen === 'lang-select') dkHome(l, due);
}
function dkTheme() { try { localStorage.setItem('aprende_theme', document.body.classList.contains('dark') ? 'light' : 'dark'); } catch(e) {} fxApplyTheme(); dkPaint(true); }
function dkHead(t, go, label) { return `<div class="dk-h"><b>${t}</b>${go ? `<button type="button" onclick="${go}">${label || 'Tout voir'}</button>` : ''}</div>`; }
function dkPanel(due) {
  const P = document.getElementById('dk-panel'), l = dkLang(), notif = notifGet().enabled, C = ghConf(), S = ghState(), home = _dkScreen === 'lang-select', y = P.scrollTop;
  const top = `<div class="dk-tools"><button type="button" class="dk-ic" onclick="openStats(dkLang())" title="Statistiques" aria-label="Statistiques">📊</button><button type="button" class="dk-ic${notif ? ' ok' : ''}" onclick="openNotifSettings()" title="Notifications" aria-label="Notifications">🔔</button><button type="button" class="dk-ic${C ? (S.err ? ' ko' : ' ok') : ''}" onclick="openSettingsModal();setTimeout(()=>{const g=document.getElementById('gh-card');if(g)g.scrollIntoView({block:'center'})},60)" title="${C ? (S.err ? 'Sauvegarde : à vérifier' : 'Sauvegarde automatique active') : 'Activer la sauvegarde'}" aria-label="Sauvegarde">☁️</button><button type="button" class="dk-ic" onclick="openSettingsModal()" title="Réglages" aria-label="Réglages">⚙️</button></div>`;
  const me = rpg ? `<div class="dk-pro"><button type="button" class="dk-hex" onclick="openHero()" aria-label="Ton héros"><b>${rpgAvatar()}</b></button><b>Niveau ${rpg.lvl}</b><span>${rpg.cls ? RPG_CLASSES[rpg.cls].n : 'Aventurier'} · ${Math.floor(rpg.gold).toLocaleString('fr-FR')} 🪙</span>${rpgBars()}</div>` : '';
  const row = (hex, a, b, click, cls) => `<button type="button" class="dk-row ${cls || ''}" onclick="${click}"><span class="dk-hex s"><b>${hex}</b></span><span><b>${a}</b><em>${b}</em></span></button>`;
  let body = '';
  if(home) {
    body = dkHead('À revoir', 'mixStart()', 'Tout mélanger') + Object.keys(DK_LANGS).map(k => row(DK_LANGS[k][0], DK_LANGS[k][1], due[k] ? `${due[k]} carte${due[k] > 1 ? 's' : ''}` : 'À jour', `dkPickTo('${k}')`)).join('');
    const R = dkRecent(4), G = ['Encore', 'Difficile', 'Bien', 'Facile'];
    if(R.length) { window._dkRec = R; body += dkHead('Derniers mots', 'openStats(dkLang())') + R.map((r, i) => row(DK_LANGS[r.l][0], crsEsc(r.w), `<i class="g${r.g}"></i>${G[r.g]}, ${dkAgo(r.t)}`, `dkWord(_dkRec[${i}].l, _dkRec[${i}].w)`)).join(''); }
  } else body = `${l === 'en' ? '<div id="dk-c1"></div>' : ''}<div id="dk-dg"></div>`;
  P.innerHTML = top + me + body; P.scrollTop = y;
  if(!home) { try { dgRenderWidget(); } catch(e) {} if(l === 'en') try { c1Render(); } catch(e) {} }
}

// ── Accueil ──
const DK_WAVE = '<svg class="dk-w" viewBox="0 0 300 46" preserveAspectRatio="none" aria-hidden="true"><path class="f" d="M0,16 C34,0 84,0 112,17 C126,26 134,40 150,40 C166,40 174,26 188,17 C216,0 266,0 300,16 L300,47 L0,47 Z"/><path class="s" d="M-4,18 C34,0 84,0 112,17 C126,26 134,40 150,40 C166,40 174,26 188,17 C216,0 266,0 304,18"/></svg>';
const DK_SIDE = '<svg class="dk-c" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="f" d="M0,0 L58,0 C72,16 60,32 84,50 C60,68 72,84 58,100 L0,100 Z"/><path class="s" d="M56,-3 C72,16 60,32 84,50 C60,68 72,84 56,103"/></svg>';
function dkHome(l, due) {
  let H = document.getElementById('dk-home'); if(!H) { H = document.createElement('div'); H.id = 'dk-home'; document.getElementById('lang-select').prepend(H); }
  const n = dkQueue(l), min = Math.max(1, Math.round(n * dkPace() / 60000)), name = DK_LANGS[l][1].toLowerCase(), data = srsLoad();
  const first = Object.keys(DK_LANGS).find(k => k !== l && due[k]);
  const hero = `<section class="dk-hero" data-l="${l}"><h1>${n ? `${n} carte${n > 1 ? 's' : ''} t'attend${n > 1 ? 'ent' : ''} en ${name}` : `Tu es à jour en ${name}`}</h1><p>${n ? `Environ ${min} min. Les plus oubliées passent d'abord.` : first ? `Il te reste ${due[first]} cartes en ${DK_LANGS[first][1].toLowerCase()}.` : 'Avance dans le parcours ou écoute une histoire.'}</p>
    <div>${n ? '<button type="button" class="gbtn" onclick="dkGo(\'srs\')">Réviser</button>' : ''}<button type="button" class="gbtn ghost" onclick="dkGo('path')">Continuer le parcours</button></div></section>`;
  const cards = Object.keys(DK_LANGS).map(k => {
    const st = crsStats(k), cur = crsCurrent(k), C = COURSES[k], u = C.units[Math.min(cur.u, C.units.length - 1)]; let acq = 0; for(const x in data) if(x.startsWith(k + ':') && data[x].reps > 0 && data[x].interval >= 21) acq++;
    return `<button type="button" class="dk-card" data-l="${k}" onclick="currentLang='${k}';openPath('${k}')"><span class="dk-pic"></span>${DK_WAVE}<span class="dk-em">${DK_LANGS[k][0]}</span><span class="dk-tx"><b>${DK_LANGS[k][1]}</b><em>${cur.u >= C.units.length ? 'Parcours terminé' : `Unité ${cur.u + 1} : ${crsEsc(u.t)}`}</em><span class="dk-bar"><i style="width:${Math.max(2, 100 * st.nodes / st.total)}%"></i></span><span class="dk-ft"><span>${due[k]} à revoir</span><span>${acq} acquis</span></span></span></button>`;
  }).join('');
  const done = crsJ('stories_done', []), S = (STORIES[l] || []), s = S.find(x => !done.includes(l + '_' + x.id)) || S[0], hard = (() => { try { return lzList(l).length; } catch(e) { return 0; } })(), T = [];
  T.push(['⏱️', 'mint', `Séance mixte`, `${mixMinutes()} minutes d'espagnol et d'anglais`, 'mixStart()']);
  if(s) { const m = s.title.match(/^(\p{Extended_Pictographic}\uFE0F?)\s*(.+)$/u); T.push([m ? m[1] : '📖', 'coral', crsEsc(m ? m[2] : s.title), `Histoire ${s.level}`, `storyPlay('${l}','${s.id}')`]); }
  if(l === 'en') T.push(['🎤', 'pink', 'Prononciation', 'Enregistre-toi et compare', 'openPronSRS()']);
  if(hard) T.push(['🩹', 'sky', 'Cartes difficiles', `${hard} carte${hard > 1 ? 's' : ''} à débloquer`, `lzOpen('${l}')`]);
  if(T.length < 3) T.push(['🃏', 'sky', 'Flashcards', 'Fais défiler tes cartes', `openFCSwipe('${l}')`]);
  if(T.length < 4) T.push(['🔀', 'pink', 'Session rapide', '15 mots au hasard', `openShuffle('${l}')`]);
  H.innerHTML = hero + dkHead('Tes langues') + `<div class="dk-cards">${cards}</div>` + dkHead('À faire maintenant', "tabGo('games')", 'Tous les jeux') + `<div class="dk-tiles">${T.slice(0, 4).map(t => `<button type="button" class="dk-tile" style="--c:var(--${t[1]})" onclick="${t[4]}">${DK_SIDE}<span class="dk-hex"><b>${t[0]}</b></span><span class="dk-tx"><b>${t[2]}</b><em>${t[3]}</em></span></button>`).join('')}</div>`;
}

// ── Branchements ──
const dkOrigShowScreen = showScreen;
showScreen = function(id) {
  dkOrigShowScreen(id); _dkScreen = id;
  if(!dkOn()) return;
  if(id === 'lang-select') crsTheme(currentLang);   // sur ordinateur, l'accueil prend le décor de la langue choisie
  dkPlace(); const p = dkPane(); if(p) p.scrollTop = 0; dkPaint();
};
// les écrans défilent dans la fenêtre, pas la page
const dkOrigScrollTo = window.scrollTo.bind(window);
window.scrollTo = function(...a) { const p = dkPane(); if(p) p.scrollTo(...a); else dkOrigScrollTo(...a); };
DK_MQ.addEventListener('change', dkApply);
window.addEventListener('resize', () => { if(dkOn()) { dkPlace(); dkPaint(); } });
