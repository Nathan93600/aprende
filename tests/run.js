#!/usr/bin/env node
/*
 * ¡Aprende! — tests automatiques (navigateur sans interface).
 *
 *   npm install playwright        (une fois ; puis : npx playwright install chromium)
 *   node tests/run.js             tous les tests
 *   node tests/run.js srs fiches  seulement certains groupes
 *   APRENDE_BACKUP=chemin/aprende-progres-AAAA-MM-JJ.json node tests/run.js
 *                                 vérifie en plus qu'une vraie sauvegarde se charge sans rien perdre
 *   node tests/run.js --globals   affiche la liste des fonctions et constantes globales (pour comparer deux versions)
 *
 * Groupes : boot, srs, jour, types, marathon, restaurer, jumelles, bloque, etapes, grammaire, niveau, donnees, fiches, audio, progression, ecrans, lecons, histoires, sauvegarde, github, fusion, rappels, ordinateur
 * À lancer avant chaque mise en ligne. Code de sortie 1 si un test échoue.
 */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const { fakeGitHub, shaOf, TOK } = require('./github.js');

const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const args = process.argv.slice(2), only = args.filter(a => !a.startsWith('--'));
const want = g => !only.length || only.includes(g);

let passed = 0, failed = 0; const warnings = [];
function ok(name, cond, detail) {
  if(cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + (detail ? '\n      ' + String(detail).slice(0, 600) : '')); }
}
const warn = m => { warnings.push(m); console.log('  ⚠ ' + m); };

function serve() {
  const srv = http.createServer((req, res) => {
    const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html');
    if(!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' });
    if(serve.swNew && path.basename(p) === 'sw.js') return res.end(fs.readFileSync(p, 'utf8').replace(/aprende-v(\d+)/, 'aprende-v$1b'));   // simule une nouvelle version
    fs.createReadStream(p).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r(srv)));
}

async function open(browser, base, setup) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.errs = [];
  page.on('pageerror', e => page.errs.push(e.message));
  await page.route(/googleapis/, r => r.abort());      // pas de réseau externe pendant les tests
  await page.goto(base + '/index.html');
  if(setup) { await page.evaluate(() => localStorage.removeItem('srs_revlog_z')); await page.evaluate(setup.fn, setup.arg); await page.reload(); }
  await page.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active'), null, { timeout: 15000 });
  await page.waitForTimeout(600);
  return page;
}
const closeModals = "try{crsCloseModal()}catch(e){}";

const SCREENS = [
  ['accueil', "showScreen('lang-select')"],
  ...['es', 'en', 'ln'].flatMap(l => [
    [l + ' parcours', `currentLang='${l}'; openPath('${l}')`],
    [l + ' jeux', `currentLang='${l}'; selectLang('${l}'); tabGo('games')`],
    [l + ' réviser', `openSRS('${l}')`],
    [l + ' révéler', `srsState.currentCard && srsReveal()`],
    [l + ' fiche', `srsState.currentCard && openFiche(srsState.currentCard.lang, srsState.currentCard.word)`],
    [l + ' planning', `${closeModals}; showSRSCalendar()`],
    [l + ' annuaire', `closeSRSCalendar(); showDirectory()`],
    [l + ' stats', `closeDirectory(); openStats('${l}')`],
    [l + ' histoires', `openStories('${l}')`],
  ]),
  ...['flashcard', 'qcm', 'typing', 'survival', 'speed', 'wordle', 'anagramme', 'quisuisje', 'blitz', 'chaine', 'conjtrainer', 'conjqcm', 'conjfill',
      'palette', 'mindmap', 'colorletters', 'aura', 'calendrier', 'lecons'].map(g => ['es jeu ' + g, `currentLang='es'; selectLang('es'); try{stopSpeed()}catch(e){}; startGame('${g}')`]),
  ['es par jour', "showScreen('screen-byday')"], ['es mélange', "showScreen('screen-shuffle')"], ['es journal', "showScreen('screen-journal')"],
  ['en flashcard', "currentLang='en'; selectLang('en'); startENGame('flashcard')"], ['en qcm', "startENGame('qcm')"],
  ['en natif', "startNative('c1')"], ['en prononciation', "openPronSRS()"], ['en accent', "openAccentLessons()"], ['en accent leçon', "accentOpen(PRON_LESSONS.length - 1)"],
  ['ln qcm', `${closeModals}; currentLang='ln'; selectLang('ln'); startLNGame('qcm')`],
  ['héros', "openHero()"], ['boutique', "openShop()"], ['badges', "openBadges()"],
  ['réglages', "openSettingsModal()"], ['programme C1', "closeModal('settings-modal'); c1OpenPlan()"],
];

// Contraste : dans la page, liste les textes trop peu lisibles sur leur fond (rapport < min).
const AUDIT = (min) => {
  const parse = c => { const m = String(c).match(/rgba?\(([^)]+)\)/); if(!m) return null; const v = m[1].split(/[,\s\/]+/).filter(Boolean).map(parseFloat); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const lum = c => { const f = x => { x /= 255; return x <= .03928 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4); }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
  const over = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const probe = document.createElement('i'); probe.style.cssText = 'position:fixed;left:-99px;background:var(--fx-paper)'; document.body.appendChild(probe);
  const paper = parse(getComputedStyle(probe).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 }; probe.remove();
  const bgOf = el => {
    const layers = [];
    for(let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = getComputedStyle(e); let c = parse(cs.backgroundColor);
      if(cs.backgroundImage && cs.backgroundImage.includes('gradient')) { const g = parse(cs.backgroundImage.slice(cs.backgroundImage.indexOf('gradient'))); if(g && g.a > .5) c = g; }
      if(c && c.a > 0) { layers.push(c); if(c.a >= .98) break; }
    }
    let base = paper; for(let i = layers.length - 1; i >= 0; i--) base = over(layers[i], base); return base;
  };
  const roots = [document.querySelector('.screen.active'), ...document.querySelectorAll('.modal-overlay.show, .modal-overlay.active, .modal.show, #tabbar, .tabbar')].filter(Boolean);
  const out = [], seen = new Set();
  for(const root of roots) for(const el of root.querySelectorAll('*')) {
    const txt = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
    if(!txt || !/[A-Za-zÀ-ÿ0-9]/.test(txt)) continue;
    const r = el.getBoundingClientRect(); if(r.width < 2 || r.height < 2) continue;
    const cs = getComputedStyle(el); if(cs.visibility === 'hidden' || cs.display === 'none') continue;
    if(el.closest('.hub-card, .unit-ban') || parseFloat(cs.webkitTextStrokeWidth) > 0) continue;
    if(document.body.classList.contains('noveil') && cs.textShadow && cs.textShadow.split('rgb').length > 3) continue;   // texte cerné sur l'image : lisible par son contour   // blanc sur couleur vive, texte à contour : voulus
    let op = 1; for(let e = el; e && e.nodeType === 1; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity); if(op < .3) continue;
    if(cs.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') continue;
    const bg = bgOf(el), fg0 = parse(cs.color); if(!fg0) continue; const fg = over(fg0, bg);
    const a = lum(fg), b = lum(bg), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    if(ratio < min) {
      const sel = (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''));
      const par = el.parentElement, psel = par ? (par.id ? '#' + par.id : par.tagName.toLowerCase() + (typeof par.className === 'string' && par.className ? '.' + par.className.trim().split(/\s+/)[0] : '')) : '';
      const key = psel + ' > ' + sel; if(seen.has(key)) continue; seen.add(key);
      out.push(key + ' « ' + txt.slice(0, 28) + ' » ' + ratio.toFixed(1) + ' fg ' + cs.color + ' bg rgb(' + [bg.r, bg.g, bg.b].map(Math.round) + ')');
    }
  }
  return out;
};

(async () => {
  const srv = await serve(), base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();
  try {
    if(args.includes('--globals')) {
      const p = await open(browser, base);
      const names = await p.evaluate(() => Object.getOwnPropertyNames(window).filter(k => typeof window[k] === 'function' && !/^(webkit|on)/.test(k) && String(window[k]).indexOf('[native code]') < 0).sort());
      // les const / let globaux ne sont pas sur window : on les lit dans les sources
      const srcs = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/<script src="([^"]+)"/g).map(s => s.slice(13, -1)).filter(s => !/^https?:/.test(s));
      const decl = new Set();
      for(const s of srcs) for(const m of fs.readFileSync(path.join(ROOT, s), 'utf8').matchAll(/^(?:const|let|var) ([A-Za-z_$][\w$]*)/gm)) decl.add(m[1]);
      console.log(JSON.stringify({ functions: names, declarations: [...decl].sort() }));
      return;
    }

    if(want('boot')) {
      console.log('\nFichiers');
      const jsFiles = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f);
      const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), swTxt = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
      const noHtml = jsFiles.filter(f => !html.includes('<script src="' + f + '"></script>')), noSw = jsFiles.filter(f => !swTxt.includes("'" + f + "'"));
      ok('chaque fichier de js/ est chargé par index.html', !noHtml.length, noHtml.join(', '));
      ok('chaque fichier de js/ est dans le cache hors connexion (sw.js)', !noSw.length, noSw.join(', '));
      const cached = [...swTxt.matchAll(/'([^'\s]+\.(?:js|css|html|json|jpg|png))'/g)].map(m => m[1]).filter(f => !fs.existsSync(path.join(ROOT, f)));
      ok('chaque fichier du cache existe', !cached.length, cached.join(', '));
    }
    if(want('boot')) {
      console.log('\nDémarrage');
      const p = await open(browser, base);
      ok('l\'appli démarre sans erreur JavaScript', p.errs.length === 0, p.errs.join(' | '));
      const g = await p.evaluate(() => ['COURSES', 'CRS_FB', 'CRS_META', 'AUDIO_MAP', 'JOURNAL_SESSIONS', 'STORIES', 'PRON_DATA'].filter(k => { try { return eval('typeof ' + k) === 'undefined'; } catch(e) { return true; } }));
      ok('les données principales sont chargées', g.length === 0, 'manquant : ' + g);
      // aucune connexion : ni compte Google, ni serveur ; seules les polices viennent d'ailleurs
      const q = await browser.newPage(), hosts = new Set(); q.on('request', x => { const h = new URL(x.url()).hostname; if(!/^(127\.0\.0\.1|localhost|)$/.test(h)) hosts.add(h); }); await q.route(/googleapis/, x => x.abort());
      await q.goto(base + '/index.html'); await q.waitForTimeout(1200); const start = await q.evaluate(() => ({ boot: _appBooted, cards: Object.keys(srsLoad()).length > 100, login: !!document.querySelector('[id*=login],[class*=login]') })); await q.close();
      const left = ['index.html', 'sw.js', 'style.css', ...fs.readdirSync(path.join(ROOT, 'js')).map(f => 'js/' + f)].filter(f => /firebase|firestore|gstatic|SYNC_LOCAL_MODE|syncCriticalFlush/i.test(fs.readFileSync(path.join(ROOT, f), 'utf8')));
      ok('démarre sans compte ni connexion (plus rien de Firebase)', start.boot && start.cards && !start.login && [...hosts].join() === 'fonts.googleapis.com' && !left.length && !fs.existsSync(path.join(ROOT, 'sync.js')), JSON.stringify({ start, hosts: [...hosts], left }));
      ok('une carte de révision par mot est créée au premier lancement', await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('srs_data') || '{}')).length > 500));
      await p.close();
    }

    if(want('bonus')) {
      console.log('\nCartes en plus : production et écoute');
      const p = await open(browser, base);
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), o = {}, DAY = 864e5, now = Date.now();
        o.judge = [xcJudgeWord('meddle', 'to meddle', 'en'), xcJudgeWord('At one point', 'back then / at one point', 'en'), xcJudgeWord('lujo', 'el lujo', 'es'), xcJudgeWord('cancion', 'canción', 'es'),
          xcJudgeWord('burgoning', 'burgeoning', 'en'), xcJudgeWord('cat', 'dog', 'en'), xcJudgeText('stop meddling in my life', 'Stop meddling in my life.'), xcJudgeText('esta manana', '¿Está mañana?'), xcJudgeText('nothing', 'Stop meddling in my life.')];
        localStorage.removeItem('extra_srs'); xcInvalidateCache(); srsRevlogSave([]);
        const data = srsLoad(), en = Object.keys(data).filter(k => k.startsWith('en:'));
        const withAudio = en.filter(k => xcListen('en', srsGetCardData('en', k.slice(3)))).slice(0, 12), plain = en.filter(k => !withAudio.includes(k)).slice(0, 6);
        [...withAudio, ...plain].forEach((k, i) => Object.assign(data[k], { reps: 4, st: 'review', interval: 30 + i, due: now + 10 * DAY, lr: now - 5 * DAY }));
        const busyKey = withAudio[0]; data[busyKey].due = now - DAY;                    // carte de base à revoir aujourd'hui
        srsSave(data);
        const vocab = JSON.stringify(Object.keys(srsLoad()).length);
        const q = xcQueue('en', now), kinds = q.news.map(e => e.xc), words = q.news.map(e => e.word);
        o.news = [kinds.filter(k => k === 'ecoute').length, kinds.filter(k => k === 'prod').length, new Set(words).size === words.length, !words.includes(busyKey.slice(3)),
          q.news.filter(e => e.xc === 'ecoute').every(e => !!xcListen('en', srsGetCardData('en', e.word)))];
        o.ln = xcQueue('ln', now).news.every(e => e.xc === 'prod');
        localStorage.setItem('xc_prod_per_day', '0'); localStorage.setItem('xc_ecoute_per_day', '0'); o.off = xcQueue('en', now).news.length; localStorage.removeItem('xc_prod_per_day'); localStorage.removeItem('xc_ecoute_per_day');
        srsState.sessionFilter = null;
        const main = srsBuildQueue('en'); o.inQueue = main.filter(c => c.xc).length === q.news.length && main.some(c => !c.xc && !c.conj);
        // une carte de production : faux, puis révélée
        const pk = q.news.find(e => e.xc === 'prod').key, word = pk.slice(8);
        openSRS('en'); srsState.forceKey = pk; srsRefresh(); await wait(80);
        o.shown = srsState.currentCard.key === pk && !!document.getElementById('conj-inp') && srsState.xcPrompt.kind === 'prod' && !document.querySelector('.srs-card.top').textContent.includes(word);
        document.getElementById('conj-inp').value = 'zzzz qqqq'; xcCheck();
        o.wrong = document.querySelector('#srs-grade-area .srs-grade-good').disabled && document.querySelector('.xc-ans').textContent.trim() === word;
        const n0 = srsRevlogLoad().length; srsGrade(2); o.refused = srsRevlogLoad().length === n0;
        srsGrade(0); await wait(450);
        o.stored = !!xcLoad()[pk] && xcLoad()[pk].reps > 0 && !(pk in srsLoad()) && JSON.stringify(Object.keys(srsLoad()).length) === vocab && srsRevlogLoad().slice(-1)[0][0] === pk;
        srsUndo(); await wait(80); o.undone = !xcLoad()[pk];
        srsState.forceKey = pk; srsRefresh(); await wait(80);
        xcCheck(true); o.self = srsState.conjGood === null && !document.querySelector('#srs-grade-area .srs-grade-good').disabled;
        srsGrade(2); await wait(450); o.graded = xcLoad()[pk].reps === 1;
        // une carte d'écoute : la phrase n'est pas affichée avant la réponse
        const ek = q.news.find(e => e.xc === 'ecoute').key;
        srsState.forceKey = ek; srsRefresh(); await wait(80);
        const text = srsState.xcPrompt.text;
        o.hidden = !!text && !document.querySelector('.srs-card.top').textContent.includes(text) && !!document.querySelector('.xc-play');
        document.getElementById('conj-inp').value = text.toLowerCase().replace(/[.,!?]/g, ''); xcCheck();
        o.heard = srsState.conjGood === true && document.querySelector('.xc-ans').textContent.includes(text);
        srsGrade(2); await wait(450);
        // le lendemain de la carte de base : pas deux cartes du même mot le même jour
        const b = buildProgressExport(); o.exported = !!b.extra_srs[pk] && !!b.extra_srs[ek] && b.xc_prod_per_day === 8;
        o.rows = document.getElementById('srs-prod-row').style.display !== 'none' && document.getElementById('srs-more-sum').textContent.includes('production 8');
        return o;
      });
      ok('correction : article ou « to » facultatif, variantes, accent en espagnol, faute de frappe', JSON.stringify(r.judge) === JSON.stringify(['ok', 'ok', 'ok', 'accent', 'near', 'ko', 'ok', 'ok', 'ko']), JSON.stringify(r.judge));
      ok('nouvelles cartes : 4 par type au plus, mots distincts, jamais le jour de la carte de base, écoute avec voix', JSON.stringify(r.news) === JSON.stringify([4, 4, true, true, true]) && r.ln && r.off === 0, JSON.stringify(r.news) + r.ln + r.off);
      ok('elles se mêlent à la file sans remplacer les cartes de base', r.inQueue);
      ok('production : le mot est caché, une réponse fausse bloque « Bien »', r.shown && r.wrong && r.refused, JSON.stringify(r));
      ok('paquet à part : le vocabulaire n\'est pas touché ; annuler fonctionne', r.stored && r.undone, JSON.stringify(r));
      ok('révéler sans taper : on se note soi-même', r.self && r.graded);
      ok('écoute : la phrase est cachée puis corrigée', r.hidden && r.heard, JSON.stringify(r));
      ok('sauvegarde et réglages des cartes en plus', r.exported && r.rows && p.errs.length === 0, p.errs.join(' | '));
      await p.close();
    }
    if(want('rapport')) {
      console.log('\nRapports d\'oral');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}; localStorage.removeItem('pending_words'); localStorage.removeItem('oral_reports'); localStorage.removeItem('c1_log');
        const deck = getDeckForLang('en')[0].en;
        const txt = `Bien sûr ! Voici le rapport :\n\n**=== RAPPORT APRENDE ===**\nDATE: 2026-11-17\nTHEME: my family tree\n**NIVEAU:** B2\nPOINTS FORTS:\n- Bon débit\n- Vocabulaire varié\nERREURS:\n- I have two cousin => I have two cousins | pluriel : le S final\n- she don't know everything about the family history that we have => she doesn't know everything about our family history that we have | 3e personne\nA DIRE PLUTOT:\n- 1. I am agree → I agree | pas de « be »\nMOTS FRANCAIS:\n- famille recomposée => a stepladder of cousins | We are a a stepladder of cousins.\nVOCABULAIRE:\n- ${deck} = déjà dans l'appli | exemple\n- on my neighbor's porch = du côté de mon père | My cousins on my neighbor's porch.\nPRONONCIATION:\n- cousins : prononce le Z final\nNON VERIFIE:\n- aucun\nPRIORITE: le S final\n=== FIN ===`;
        const R = orParse(txt);
        o.parse = [R.ok, R.date, R.theme, R.level, R.priority, R.strengths.length, R.errors.length, R.better.length, R.french.length, R.vocab.length, R.pron.length, R.unchecked.length, R.better[0].a, R.better[0].b, R.errors[0].n, R.pron[0].a];
        o.bad = orParse('Super session aujourd\'hui, tu as bien parlé !').ok;
        o.prompts = [c1PromptText('audio').includes('=== RAPPORT APRENDE ===') && c1PromptText('audio').includes('audio recording') && !c1PromptText('audio').includes('{'),
          c1PromptText('free').includes('=== RAPPORT APRENDE ===') && c1PromptText('free').includes('freely') && !c1PromptText('free').includes('{'),
          c1PromptText('read').includes('=== RAPPORT APRENDE ===') && c1PromptText('read').includes('reading a text') && c1PromptText('read').trim().endsWith('Text (optional):') && !c1PromptText('read').includes('{'),
          (c1GeminiMenu(), document.querySelectorAll('.c1g-opt').length === 3) && (crsCloseModal(), true), c1PromptText('chat').includes('RAPPORT, stop') && c1PromptText('chat').includes('PRIORITE:')];
        orOpen(); document.getElementById('or-text').value = txt; orSet('src', 'gemini'); orAnalyse();
        o.review = document.querySelectorAll('.or-item').length;
        o.unchecked = orState.items.filter(x => !x.on).length;     // la longue phrase corrigée n'est pas cochée d'office
        orImport();
        const pw = pwLoad(), rep = orLoad();
        o.added = [orState.added, orState.dup, pw.map(x => x.w).join('|'), pw.every(x => x.l === 'en' && x.c)];
        o.stored = rep.length === 1 && rep[0].d === '2026-11-17' && rep[0].src === 'gemini' && rep[0].level === 'B2' && rep[0].raw.includes('RAPPORT APRENDE');
        o.talk = c1Log()['2026-11-17'].talk === true;
        o.exported = buildProgressExport().oral_reports.length === 1 && !!buildProgressExport().c1_log['2026-11-17'];
        o.dash = orLastHTML().includes('B2');
        return o;
      });
      ok('le rapport est lu malgré le texte autour et le gras', JSON.stringify(r.parse) === JSON.stringify([true, '2026-11-17', 'my family tree', 'B2', 'le S final', 2, 2, 1, 1, 2, 1, 0, 'I am agree', 'I agree', 'pluriel : le S final', 'cousins']), JSON.stringify(r.parse));
      ok('un texte libre est signalé comme non reconnu ; les deux consignes contiennent le format', r.bad === false && r.prompts.every(Boolean), JSON.stringify(r.prompts));
      ok('les éléments cochés rejoignent les mots en attente, sans doublon', r.review === 6 && r.unchecked === 1 && JSON.stringify(r.added) === JSON.stringify([4, 1, "I agree|a stepladder of cousins|on my neighbor's porch|I have two cousins", true]), JSON.stringify([r.review, r.unchecked, r.added]));
      ok('le rapport est gardé, la conversation du jour cochée, le tout dans la sauvegarde', r.stored && r.talk && r.exported && r.dash && p.errs.length === 0, JSON.stringify(r) + p.errs.join(' | '));
      await p.close();
    }
    if(want('difficiles')) {
      console.log('\nAtelier des cartes difficiles');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}, data = srsLoad(), es = Object.keys(data).filter(k => k.startsWith('es:')).slice(0, 5);
        o.none = lzList('es').length;
        es.forEach((k, i) => Object.assign(data[k], { reps: 5, st: 'review', interval: 3, due: Date.now() + 864e5, lapses: i === 4 ? 1 : 2 + i, leech: i === 0 }));
        srsSave(data);
        const before = localStorage.getItem('srs_data') + localStorage.getItem('srs_revlog_z');
        const L = lzList('es'); o.list = [L.length, L[0].word === es[0].slice(3), L[1].lapses];
        openSRS('es'); o.btn = document.getElementById('srs-leech-btn').style.display !== 'none' && document.getElementById('srs-leech-btn').textContent.includes('4');
        lzOpen('es');
        o.study = !!document.querySelector('.lz-tip') && document.querySelector('.lz-word').textContent.includes(lz.items[0].word);
        lzTest(); o.test = !document.querySelector('.lz').textContent.includes(lz.items[0].word) || lz.items[0].word === lz.items[0].fr;
        document.getElementById('lz-inp').value = lz.items[0].word; lzCheck(); o.right = lz.verdict === 'ok'; lzNext();
        lzTest(); document.getElementById('lz-inp').value = 'zzzzzz'; lzCheck(); o.wrong = lz.verdict === 'ko'; lzNext();
        lzTest(); lzCheck(true); o.self = lz.verdict === 'self'; lzMark(true);
        lzTest(); lzCheck(true); lzMark(false);
        o.done = lz.phase === 'done' && lz.ok.length === 2 && lz.ko.length === 2 && !!document.querySelector('.lz-score');
        lzOpen('es', lz.redo); o.redo = lz.items.length === 2;
        o.untouched = before === localStorage.getItem('srs_data') + localStorage.getItem('srs_revlog_z');
        return o;
      });
      ok('les cartes les plus ratées sont listées, sangsues d\'abord', r.none === 0 && JSON.stringify(r.list) === JSON.stringify([4, true, 5]) && r.btn, JSON.stringify(r));
      ok('astuce d\'abord, puis test sans le mot sous les yeux', r.study && r.test);
      ok('réponse tapée ou auto-évaluée, bilan, reprise des ratées', r.right && r.wrong && r.self && r.done && r.redo, JSON.stringify(r));
      ok('l\'atelier ne change ni les cartes ni l\'historique', r.untouched && p.errs.length === 0, p.errs.join(' | '));
      await p.close();
    }
    if(want('succes')) {
      console.log('\nSuccès anglais et espagnol');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}, DAY = 864e5, now = Date.now(); localStorage.removeItem('badges_earned');
        const ids = BADGES_DEF.map(b => b.id); o.unique = new Set(ids).size === ids.length;
        o.groups = ['en', 'es'].map(g => BADGES_DEF.filter(b => b.g === g).length);
        o.allCheck = BADGES_DEF.every(b => typeof b.check === 'function');
        const data = srsLoad(), en = Object.keys(data).filter(k => k.startsWith('en:')).slice(0, 25), log = [];
        en.forEach(k => Object.assign(data[k], { reps: 3, st: 'review', interval: 25 }));
        srsSave(data);
        for(let i = 0; i < 160; i++) log.push([en[i % 25], now - 3600e3, 2, 2]);
        ['presente', 'preterito', 'perfecto', 'imperfecto', 'futuro', 'subjuntivo', 'imperativo', 'condicional', 'subj_imperfecto'].forEach(t => log.push(['conj:hablar|' + t, now, 2, 0]));
        log.push(['prod:en:x', now, 0, 0]);
        srsRevlogSave(log);
        const got = badgeCheck().map(b => b.id);
        o.got = ['en_mature25', 'en_day150', 'es_tenses'].every(x => got.includes(x)) && !got.includes('en_mature100') && !got.includes('en_prod50') && !got.includes('es_conj50');
        o.prog = BADGES_DEF.find(b => b.id === 'en_mature100').p();
        o.again = badgeCheck().length === 0;   // déjà obtenus : pas de seconde notification
        openBadges(); o.screen = document.querySelectorAll('.badge-sec').length === 3 && !!document.querySelector('.badge-item .bprog');
        o.saved = buildProgressExport().badges_earned.includes('en_mature25');
        return o;
      });
      ok('identifiants uniques, des succès anglais et espagnols', r.unique && r.groups[0] >= 15 && r.groups[1] >= 15 && r.allCheck, JSON.stringify(r.groups));
      ok('ils se débloquent sur les vraies données, une seule fois', r.got && r.again, JSON.stringify(r));
      ok('progression affichée, écran par langue, succès dans la sauvegarde', JSON.stringify(r.prog) === JSON.stringify([25, 100]) && r.screen && r.saved && p.errs.length === 0, JSON.stringify(r.prog) + p.errs.join(' | '));
      await p.close();
    }
    if(want('limites')) {
      console.log('\nLimites de cartes par langue');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}; ['es', 'en', 'ln'].forEach(l => { localStorage.removeItem('srs_new_per_day_' + l); localStorage.removeItem('xc_prod_per_day_' + l); });
        localStorage.setItem('srs_new_per_day', '12');
        o.legacy = ['es', 'en', 'ln'].map(l => srsNewPerDay(l));          // l'ancien réglage commun reste la valeur de départ
        openSRS('en'); srsSetNewPerDay(10); openSRS('es'); srsSetNewPerDay(-5);
        o.split = ['es', 'en', 'ln'].map(l => srsNewPerDay(l));
        o.shown = document.getElementById('srs-npd-value').textContent === '7' && document.getElementById('srs-npd-label').textContent.includes('🇪🇸');
        openSRS('en'); o.shownEn = document.getElementById('srs-npd-value').textContent === '22';
        xcSetPerDay('prod', 4); openSRS('es'); o.xc = [xcPerDay('prod', 'en'), xcPerDay('prod', 'es')];
        const b = buildProgressExport(); o.saved = b.srs_new_per_day_by_lang.en === 22 && b.srs_new_per_day_by_lang.es === 7 && b.xc_per_day_by_lang.en.prod === 12;
        return o;
      });
      ok('chaque langue a sa limite de nouvelles cartes, en partant de l\'ancienne', JSON.stringify(r.legacy) === '[12,12,12]' && JSON.stringify(r.split) === '[7,22,12]' && r.shown && r.shownEn, JSON.stringify(r));
      ok('les cartes en plus aussi, et la sauvegarde garde les trois', JSON.stringify(r.xc) === '[12,8]' && r.saved && p.errs.length === 0, JSON.stringify(r) + p.errs.join(' | '));
      await p.close();
    }
    if(want('c1')) {
      console.log('\nProgramme C1 dans le tableau de bord');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const DAY = 864e5, start = new Date(C1_PLAN.start + 'T04:00:00').getTime(), o = {};
        const data = srsLoad(), keys = Object.keys(data).filter(k => k.startsWith('en:')).slice(0, 60), log = srsRevlogLoad();
        const t0 = start + 10 * DAY;                       // semaine 2 du programme
        keys.forEach((k, i) => { Object.assign(data[k], { reps: 3, st: 'review', interval: i < 20 ? 30 : 5, due: t0 + 5 * DAY }); if(i >= 20 && i < 48) log.push([k, t0 - (i % 14) * DAY, 2, 0]); });
        srsSave(data); srsRevlogSave ? srsRevlogSave(log) : localStorage.setItem('srs_revlog', JSON.stringify(log));
        try { srsRevlogInvalidateCache(); } catch(e) {}
        srsRevlogSave(log);
        const L = {}; L[c1Day(new Date(start + 7 * DAY))] = { done: true, talk: true, listen: true }; L[c1Day(new Date(start + 8 * DAY))] = { talk: true }; L[c1Day(new Date(start + 1 * DAY))] = { done: true };
        localStorage.setItem('c1_log', JSON.stringify(L));
        const a = c1Progress(t0);
        o.a = [a.wi, a.mature, a.pipeline, a.target, a.weekTarget, a.pace, a.week.done, a.week.talk, a.week.listen, a.allDone, a.elapsed, a.talkMin, a.listenMin];
        o.eta = a.eta > t0 && a.lateWeeks === Math.round((a.eta - a.end) / DAY / 7);
        const before = c1Progress(start - 3 * DAY); o.before = [before.started, before.weekTarget, before.elapsed];
        const after = c1Progress(start + 200 * DAY); o.after = after.finished;
        // aucun rythme : pas d'estimation inventée
        srsRevlogSave([]);
        const none = c1Progress(t0); o.none = [none.pace, none.eta];
        openStats('en'); o.shown = !!document.querySelector('#stats-content .c1d');
        openStats('es'); o.hidden = !document.querySelector('#stats-content .c1d');
        return o;
      });
      ok('semaine, mots acquis, cartes en cours, rythme et régularité sont justes', JSON.stringify(r.a) === JSON.stringify([1, 20, 40, 690, 85, 2, 1, 2, 1, 2, 11, 50, 15]), JSON.stringify(r.a));
      ok('la date estimée découle du rythme ; sans nouvelle carte, pas d\'estimation', r.eta && JSON.stringify(r.none) === JSON.stringify([0, null]), JSON.stringify(r.none));
      ok('avant le début et après la fin du programme', JSON.stringify(r.before) === JSON.stringify([false, 0, 0]) && r.after === true, JSON.stringify(r.before));
      ok('le suivi C1 n\'apparaît que dans le tableau de bord anglais', r.shown && r.hidden && p.errs.length === 0, p.errs.join(' | '));
      await p.close();
    }
    if(want('mots')) {
      console.log('\nMots notés dans l\'appli (« + mot »)');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}; localStorage.removeItem('pending_words');
        selectLang('en'); openPath('en');
        o.fabPath = document.getElementById('pw-fab').classList.contains('show');
        const deck = getDeckForLang('en')[0].en, unit = COURSES.es.units[0].w[0][0];
        o.add = pwAdd('  zzz  newword ', 'en', 'vu  quelque part').ok === true && pwLoad()[0].w === 'zzz newword' && pwLoad()[0].c === 'vu quelque part';
        o.dupList = pwAdd('ZZZ newword', 'en').dup === 'list';
        o.dupDeck = pwAdd(deck.toUpperCase(), 'en').dup === 'app';
        o.dupUnit = pwAdd('  ' + unit, 'es').dup === 'app';
        o.otherLang = pwAdd(deck, 'fr').ok === true;        // un mot français n'est pas comparé aux paquets
        o.empty = pwAdd('   ', 'en').empty === true;
        o.count = pwLoad().length;
        pwOpen();
        o.sheet = document.getElementById('crs-modal').classList.contains('show') && document.querySelectorAll('.pw-item').length === 2;
        document.getElementById('pw-word').value = deck; pwSetLang('en'); pwSubmit();
        o.warns = !!document.querySelector('.pw-msg.dup') && pwLoad().length === 2;
        o.badge = document.getElementById('pw-fab-n').textContent === '2';
        o.exported = JSON.stringify(buildProgressExport().pending_words) === JSON.stringify(pwLoad());
        o.text = pwText().includes('zzz newword — vu quelque part');
        // un mot arrivé dans l'appli quitte la liste
        const list = pwLoad(); list.push({ w: deck, l: 'en', t: 1 }); localStorage.setItem('pending_words', JSON.stringify(list));
        o.cleaned = pwClean() === 1 && pwLoad().length === 2;
        pwRemove(pwLoad()[0].t); o.removed = pwLoad().length === 1;
        crsCloseModal(); openSRS('en');
        o.fabSrs = document.getElementById('pw-fab').classList.contains('show');
        return o;
      });
      ok('le bouton « + mot » est sur Parcours, pas sur Réviser', r.fabPath && !r.fabSrs);
      ok('un mot s\'ajoute, espaces nettoyés, avec son contexte', r.add && r.empty && r.count === 2 && r.otherLang, JSON.stringify(r));
      ok('un mot déjà dans l\'appli ou déjà noté est refusé', r.dupList && r.dupDeck && r.dupUnit && r.warns, JSON.stringify(r));
      ok('la fenêtre liste les mots et le compteur suit', r.sheet && r.badge && r.text && r.removed, JSON.stringify(r));
      ok('la liste part dans la sauvegarde et se vide des mots arrivés dans l\'appli', r.exported && r.cleaned && p.errs.length === 0, JSON.stringify(r) + p.errs.join(' | '));
      await p.close();
    }
    if(want('conjugaison')) {
      console.log('\nConjugaison (cartes et leçons)');
      const p = await open(browser, base);
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), o = {};
        o.judge = [conjJudge('tuve', 'tuve'), conjJudge(' Tuve. ', 'tuve'), conjJudge('hablo', 'habló'), conjJudge('tuvé', 'tuve'), conjJudge('tengo', 'tuve'), conjJudge('me acuerdo', 'me acuerdo')];
        o.badSent = CONJ_SENT.filter(s => !CONJ_DB[s[0]] || !CONJ_DB[s[0]][s[1]] || !CONJ_DB[s[0]][s[1]][s[2]] || !conjPersonOk(s[1], s[2]) || s[3].split('___').length !== 2 || !s[3].includes(s[5]) || !s[4]).map(s => s[3]);
        o.badDb = Object.keys(CONJ_DB).filter(v => CONJ_BASE_TENSES.concat(['perfecto', 'subj_imperfecto']).some(t => !CONJ_DB[v][t] || CONJ_DB[v][t].length !== 6 || CONJ_DB[v][t].some(f => !f)));
        const cov = new Set(CONJ_SENT.map(s => s[0] + '|' + s[1]));
        o.noSent = []; Object.keys(CONJ_DB).forEach(v => CONJ_TENSES.forEach(t => { if(CONJ_DB[v][t] && !cov.has(v + '|' + t)) o.noSent.push(v + '|' + t); }));
        const D = CONJ_DB;
        o.derived = [D.hacer.perfecto[0], D.levantarse.perfecto[3], D.decir.subj_imperfecto[3], D.ir.subj_imperfecto[1], D.hablar.subj_imperfecto[3], D.moverse.subj_imperfecto[0],
          D.tener.imperativo[1], D.hacer.imperativo.join(','), D.levantarse.imperativo.slice(1).join(','), D.acordarse.imperativo[1], D.moverse.imperativo[2], D.ir.imperativo[3], String(D.hablar.imperativo[0]), String(D.poder.imperativo)];
        o.pronouns = [conjAnswer(CONJ_SENT.find(s => s[6] === 'dámelo')), conjFill(CONJ_SENT.find(s => s[6] === 'vete')).slice(0, 5), conjCap('Ayer ___', 'tuve')];
        // mode ustedes : vosotros n'est jamais demandé
        conjSetUstedes(true);
        o.ustedes = [conjPersonOk('presente', 4), conjPron('presente', 5), [0, 1, 2, 3, 4, 5, 6, 7].map(n => conjPrompt('conj:vivir|presente', { p: n }).person).includes(4), conjLessonPicks(27, 200).some(x => CONJ_SENT[x.c][2] === 4)];
        conjSetUstedes(false);
        o.vosotros = [conjPersonOk('presente', 4), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(n => conjPrompt('conj:hablar|futuro', { p: n }).person).includes(4)];
        o.impNoYo = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].every(n => conjPrompt('conj:hablar|imperativo', { p: n }).person !== 0 && !!conjPrompt('conj:hablar|imperativo', { p: n }).answer);
        localStorage.setItem('conj_srs', '{}'); conjInvalidateCache(); localStorage.setItem('conj_per_day', '10');
        const vocab = Object.keys(srsLoad()).length;
        srsState.sessionFilter = null;
        o.es = srsBuildQueue('es').filter(c => c.conj).length; o.en = srsBuildQueue('en').filter(c => c.conj).length;
        localStorage.setItem('conj_per_day', '0'); o.off = srsBuildQueue('es').filter(c => c.conj).length; localStorage.setItem('conj_per_day', '10');
        // une carte : réponse fausse, puis juste
        openSRS('es'); srsState.forceKey = 'conj:tener|preterito'; srsRefresh(); await wait(80);
        o.shown = !!document.getElementById('conj-inp') && srsState.currentCard.key === 'conj:tener|preterito';
        const expect = srsState.conjPrompt.answer;
        document.getElementById('conj-inp').value = conjStrip(expect) === expect ? expect + 'x' : conjStrip(expect); conjCheck();
        o.wrongBlocks = document.querySelector('#srs-grade-area .srs-grade-good').disabled && !document.querySelector('#srs-grade-area .srs-grade-again').disabled;
        const logLen = srsRevlogLoad().length;
        srsGrade(2); o.refused = srsRevlogLoad().length === logLen;
        srsGrade(0); await wait(450);
        const rec = conjLoad()['conj:tener|preterito'];
        o.stored = !!rec && rec.reps > 0 && !('conj:tener|preterito' in srsLoad()) && Object.keys(srsLoad()).length === vocab;
        o.logged = srsRevlogLoad().slice(-1)[0][0] === 'conj:tener|preterito';
        o.samePerson = (rec.p || 0) === 0;
        srsUndo(); await wait(80);
        o.undone = !conjLoad()['conj:tener|preterito'] && srsRevlogLoad().length === logLen;
        srsState.forceKey = 'conj:tener|preterito'; srsRefresh(); await wait(80);
        document.getElementById('conj-inp').value = srsState.conjPrompt.answer; conjCheck();
        o.rightAllows = !document.querySelector('#srs-grade-area .srs-grade-good').disabled;
        srsGrade(2); await wait(450);
        o.rotates = conjLoad()['conj:tener|preterito'].p === 1;
        // sauvegarde
        const b = buildProgressExport ? buildProgressExport() : null;
        o.exported = !!(b && b.conj_srs && b.conj_srs['conj:tener|preterito']);
        // une erreur en leçon rapproche la carte
        const data = srsLoad(), k = Object.keys(data).find(x => x.startsWith('es:'));
        if(k) {
          Object.assign(data[k], srsNextState(srsNextState({ ...data[k], reps: 0, st: 'new' }, 3, k, Date.now() - 40 * 86400000), 2, k, Date.now() - 30 * 86400000));
          data[k].due = Date.now() + 20 * 86400000; srsSave(data);
          const mem = JSON.stringify([data[k].s, data[k].d, data[k].reps, data[k].interval]);
          const word = k.slice(3);
          const msg = crsMissToSrs('es', { t: 'ft', w: [word, 'x'] });
          const c2 = srsLoad()[k]; o.bumped = (!!msg && c2.due <= srsStartOfToday() + 86400000 && JSON.stringify([c2.s, c2.d, c2.reps, c2.interval]) === mem) || ('état ' + data[k].st + ' ' + msg);
        } else o.bumped = 'aucune carte étudiée';
        o.lessonBump = conjBump('ser', 'subjuntivo') && conjLoad()['conj:ser|subjuntivo'].pri === 1;
        // la carte lit la voix enregistrée (pas la voix du téléphone)
        { let rec = null; const orig = playRecorded; playRecorded = (l, t) => { rec = t; return true; };
          srsState.forceKey = 'conj:tener|preterito'; srsRefresh(); await wait(80); document.getElementById('conj-inp').value = srsState.conjPrompt.answer; conjCheck();
          o.voice = !!rec && rec.includes(srsState.conjPrompt.answer); playRecorded = orig; srsGrade(2); await wait(450); }
        o.picks = [0, 7, 14, 20].map(u => conjLessonPicks(u, 3).map(x => CONJ_SENT[x.c][1]));
        // Atelier conjugaison : une partie par mode, réponses justes sauf la première
        o.atelier = {};
        for(const mode of ['mix', 'fill', 'qcm', 'table', 'mix:imperativo', 'table:imperativo', 'fill:subj_imperfecto', 'qcm:perfecto']) {
          selectLang('es'); initCT(mode.split(':')[0]); ctChooseTense(mode.includes(':') ? mode.split(':')[1] : mode === 'mix' ? 'mix' : 'preterito'); ctSetDiff(0); ctStart();
          let n = 0, first = true;
          while(ct.phase === 'play' && n++ < 80) {
            const ex = ct.exercises[ct.idx];
            if(ex.type === 'qcm' || ex.type === 'identify') { const i = first ? ct.opts.findIndex(x => x !== ct.correctAnswer) : ct.opts.indexOf(ct.correctAnswer); document.querySelector(`#ct-body .opt[data-i="${i}"]`).click(); }
            else if(ex.type === 'fill') document.getElementById('ct-input').value = first ? conjStrip(ct.correctAnswer) + 'x' : ct.correctAnswer.toUpperCase() === ct.correctAnswer ? ct.correctAnswer : ct.correctAnswer;
            else document.querySelectorAll('#ct-body .cw-cell:not([readonly])').forEach(c => { c.value = first ? 'x' : ex.forms[+c.dataset.idx]; });
            first = false;
            ctAction(); ctAction(); await wait(5);
          }
          o.atelier[mode] = ct.phase === 'done' && ct.errors === 1 && ct.correct >= 8 && !!document.querySelector('.cw-done') && ct.missed.length === 1;
        }
        o.atelierStars = (ctGetStars().preterito || 0) >= 2;
        return o;
      });
      ok('accents exigés : hablo ≠ habló', JSON.stringify(r.judge) === JSON.stringify(['ok', 'ok', 'accent', 'accent', 'ko', 'ok']), JSON.stringify(r.judge));
      ok('chaque phrase a un blanc, un déclencheur et une forme connue', r.badSent.length === 0, r.badSent.slice(0, 4).join(' | '));
      ok('chaque verbe a ses temps complets', r.badDb.length === 0, r.badDb.join(', '));
      ok('chaque carte de conjugaison a au moins une phrase', r.noSent.length === 0, r.noSent.slice(0, 8).join(', '));
      ok('temps calculés : passé composé, subjonctif imparfait, impératif', JSON.stringify(r.derived) === JSON.stringify(['he hecho', 'nos hemos levantado', 'dijéramos', 'fueras', 'habláramos', 'me moviera', 'ten', ',haz,haga,hagamos,haced,hagan', 'levántate,levántese,levantémonos,levantaos,levántense', 'acuérdate', 'muévase', 'vamos', 'null', 'undefined']), JSON.stringify(r.derived));
      ok('impératif : pas de « yo », pronoms collés (dámelo), majuscule en début de phrase', r.impNoYo && JSON.stringify(r.pronouns) === JSON.stringify(['dámelo', '¡Vete', 'tuve']), JSON.stringify(r.pronouns));
      ok('réglage ustedes : vosotros n\'est plus demandé ; par défaut il l\'est', JSON.stringify(r.ustedes) === JSON.stringify([false, 'ellos / ustedes', false, false]) && JSON.stringify(r.vosotros) === JSON.stringify([true, true]), JSON.stringify([r.ustedes, r.vosotros]));
      ok('les cartes de conjugaison entrent dans Réviser en espagnol seulement, dans la limite du jour', r.es > 0 && r.es <= 10 && r.en === 0 && r.off === 0, `es ${r.es}, en ${r.en}, à 0 : ${r.off}`);
      ok('la carte s\'affiche avec son champ de saisie', r.shown);
      ok('réponse fausse : « Bien » et « Facile » sont bloqués', r.wrongBlocks && r.refused);
      ok('la carte est rangée à part, sans toucher au vocabulaire', r.stored && r.logged && r.samePerson);
      ok('annuler retire la carte et sa ligne d\'historique', r.undone);
      ok('réponse juste : la personne demandée change au passage suivant', r.rightAllows && r.rotates);
      ok('la sauvegarde contient les cartes de conjugaison', r.exported);
      ok('une erreur en leçon fait revenir la carte demain, sans changer sa mémoire', r.bumped === true, String(r.bumped));
      ok('un verbe raté en leçon passe en tête des nouvelles cartes', r.lessonBump);
      ok('la carte de conjugaison lit la voix enregistrée', r.voice === true);
      ok('les leçons ne demandent que des temps déjà vus', r.picks[0].every(t => t === 'presente') && r.picks[1].every(t => ['presente', 'preterito'].includes(t)) && r.picks[1].includes('preterito') && r.picks[2].includes('imperativo') && !r.picks[2].includes('subj_imperfecto') && r.picks.every(x => x.length === 3), JSON.stringify(r.picks));
      ok('atelier conjugaison : une partie se joue jusqu\'au bout dans les 4 modes', Object.values(r.atelier).every(Boolean) && r.atelierStars && p.errs.length === 0, JSON.stringify(r.atelier) + ' ' + p.errs.join(' | '));
      await p.close();
    }
    if(want('stockage')) {
      console.log('\nStockage de la progression');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}, KEYS = ['en:dial', 'es:hace nada', 'prod:en:lisière « é »', 'conj:tener|preterito', 'en:a / b'], R = n => Math.floor(Math.random() * n), raw = () => localStorage.getItem(RV_KEY_Z), J = JSON.stringify;
        const mk = (n, t = 1.79e12) => Array.from({ length: n }, () => [KEYS[R(5)] + (R(3) ? '' : R(4000)), (t += R(4) ? R(9e4) : R(4e8)), R(4), R(4), R(5) ? R(200) : R(36500), R(60001)]);
        // aller-retour sur 60 historiques au hasard, puis ajout une par une = encodage complet
        o.round = Array.from({ length: 60 }, (_, i) => mk(i * 7)).every(l => J(rvDecode(rvText(rvEncode(l)))) === J(l));
        const L = mk(500); srsRevlogSave([]); const live = srsRevlogLoad(); L.forEach(x => { live.push(x); srsRevlogSave(live); });
        o.append = raw() === rvText(rvEncode(L)) && localStorage.getItem('srs_revlog') === null;
        live.length = 480; srsRevlogSave(live); live.push(L[499]); srsRevlogSave(live); srsRevlogInvalidateCache(); o.undo = J(srsRevlogLoad()) === J(L.slice(0, 480).concat([L[499]]));
        o.per = Math.round((raw().length) / 481);
        // ancien format : lu, puis réuni sans doublon avec le nouveau
        srsRevlogSave(L.slice(0, 300)); localStorage.setItem('srs_revlog', J(L.slice(250))); srsRevlogInvalidateCache(); o.merge = J(srsRevlogLoad()) === J(L);
        storeBoot(); srsRevlogInvalidateCache(); o.migrated = localStorage.getItem('srs_revlog') === null && J(srsRevlogLoad()) === J(L);
        // entrée inattendue, horloge reculée : rien n'est perdu
        const odd = L.slice(0, 5).concat([['en:x', 1.8e12, 2, 2, 3.5, 10]]); srsRevlogSave(odd); srsRevlogInvalidateCache(); o.odd = J(srsRevlogLoad()) === J(odd);
        const back = L.slice(0, 5).concat([['en:x', L[0][1] - 5000, 2, 2, 3, 10]]); srsRevlogSave(back); srsRevlogInvalidateCache(); o.clock = srsRevlogLoad().length === 6 && srsRevlogLoad()[0][0] === 'en:x';
        // texte abîmé : mis de côté, jamais écrasé
        srsRevlogSave(L); const good = raw(), bads = [good.slice(0, -1), good.slice(0, -40), good.replace('"n":500', '"n":499'), good.slice(0, 200), 'zzz']; o.bad = bads.every(b => { localStorage.removeItem(RV_BAD); localStorage.setItem(RV_KEY_Z, b); srsRevlogInvalidateCache(); const l = srsRevlogLoad(); l.push(L[0]); srsRevlogSave(l); return l.length === 1 && localStorage.getItem(RV_BAD) === b; });
        localStorage.removeItem(RV_BAD);
        // stockage plein : prévenu, l'appli continue
        srsRevlogSave(L); const set = Storage.prototype.setItem; let msg = ''; const keep = showToast; showToast = m => { msg = m; };
        Storage.prototype.setItem = function() { throw new DOMException('plein', 'QuotaExceededError'); };
        try { srsSave(srsLoad()); srsRevlogSave(srsRevlogLoad().concat([L[0]])); o.full = /stockage est plein/.test(msg); } catch(e) { o.full = String(e); }
        Storage.prototype.setItem = set; showToast = keep; srsRevlogInvalidateCache(); o.kept = srsRevlogLoad().length === 500;
        // un historique restauré ne frappe pas le boss
        rpg.revSeen = 0; const hp = J(rpg.boss), old = [['en:dial', Date.now() - 9 * 864e5, 2, 2, 4, 10]]; srsRevlogSave(old); rpgSync(true); o.boss = J(rpg.boss) === hp && rpg.revSeen === 1;
        srsRevlogSave([]);
        // compression transparente (js/store-z.js)
        const D = localStorage, rnd = n => Array.from({ length: n }, () => 'abcé ñ😀{}"\\\n0123€'.charAt(R(20)) + (R(6) ? '' : 'répétition ')).join('');
        o.zip = [2000, 2001, 5000, 70000, 200000].every(n => { const t = rnd(n); D.setItem('oral_reports', t); return D.getItem('oral_reports') === t; }) && ['', 'a', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'.repeat(900), 'é'.repeat(70000)].every(t => zUnpack(zPack(t)) === t);
        srsInvalidateCache(); const cards = srsLoad(); srsSave(cards); const txt = J(cards), st = zStore.raw('srs_data~z');
        o.small = zStore.raw('srs_data') === null && D.getItem('srs_data') === txt && st.length * 3.5 < txt.length; o.ratio = +(txt.length / st.length).toFixed(1);
        D.setItem('srs_data', '{}'); o.short = zStore.raw('srs_data') === '{}' && zStore.raw('srs_data~z') === null; D.removeItem('srs_data'); o.gone = D.getItem('srs_data') === null;
        // l'ancienne version a réécrit par-dessus : la progression la plus complète gagne, l'autre est gardée
        const rich = JSON.parse(txt); Object.values(rich).slice(0, 50).forEach(c => { c.reps = 9; }); srsSave(rich); const RT = J(rich);
        Object.getOwnPropertyDescriptor(Storage.prototype, 'setItem'); D['srs_data'] = J({ 'en:dial': { reps: 1 } }); o.both = D.getItem('srs_data') === RT && zStore.raw('srs_data') === null && zUnpack(zStore.raw('srs_data~autre')).includes('en:dial'); D.removeItem('srs_data~autre');
        // texte compressé abîmé : mis de côté et signalé
        const zz = zStore.raw('srs_data~z'); o.zbad = [zz.slice(0, -1), zz.slice(0, 900), zz.replace(/^1;\d+/, '1;77'), 'zzz'].every(b => { D.removeItem('srs_data~illisible'); D.setItem('srs_data~z', b); const g = D.getItem('srs_data'); return g === null && D.getItem('srs_data~illisible') === b; }) && _zLost === 'srs_data';
        D.removeItem('srs_data~illisible'); D.setItem('srs_data', txt); D.removeItem('oral_reports'); srsInvalidateCache();
        return o;
      });
      // cartes illisibles au démarrage : la vieille progression intégrée ne remplace pas la vraie
      const keepHero = await p.evaluate(() => { const now = Date.now(); srsRevlogSave([['en:dial', now - 9e5, 2, 2, 4, 10], ['en:rampant', now - 8e5, 2, 2, 4, 10]]); rpg.lvl = 99; rpgSave(); localStorage.setItem('en_xp', '123456'); localStorage.removeItem('srs_data'); localStorage.setItem('srs_data~z', '1;9;9;zzz'); return true; });
      await p.reload(); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(3400);
      const h = await p.evaluate(() => ({ lvl: rpg.lvl, xp: localStorage.getItem('en_xp'), n: srsRevlogLoad().length, aside: localStorage.getItem('srs_data~illisible'), toast: (document.getElementById('store-modal') || {}).textContent || '' }));
      ok('cartes illisibles : signalé, et ni le héros, ni l\'XP, ni l\'historique ne sont écrasés', keepHero && h.lvl >= 99 && h.xp === '123456' && h.n === 2 && h.aside === '1;9;9;zzz' && /illisible/.test(h.toast), JSON.stringify(h));
      ok('grosses données compressées sans que l\'appli le voie, relues à l\'identique', r.zip && r.small && r.short && r.gone, JSON.stringify(r));
      ok('deux versions ou texte abîmé : la plus complète est gardée, rien n\'est effacé', r.both && r.zbad, JSON.stringify(r));
      ok('historique compact : relu à l\'identique, ajout et annulation compris', r.round && r.append && r.undo && r.per < 25, JSON.stringify(r));
      ok('ancien format converti et réuni sans doublon ni perte', r.merge && r.migrated && r.odd && r.clock, JSON.stringify(r));
      ok('historique abîmé mis de côté ; stockage plein signalé sans bloquer', r.bad && r.full === true && r.kept && r.boss && p.errs.length === 0, JSON.stringify(r) + p.errs.join(' | '));
      await p.close();
    }
    if(want('github')) {
      console.log('\nSauvegarde automatique sur GitHub');
      const G = { files: {}, priv: true, fail: 0, puts: 0, log: [], n: 0 };
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      await ctx.route(/googleapis/, x => x.abort());
      await ctx.route('https://api.github.com/**', fakeGitHub(G, TOK));
      const boot = async () => { const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.asked = d.message(); d.accept(); }); await p.goto(base + '/index.html'); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(400); return p; };
      let p = await boot();
      const seed = n => p.evaluate(n => { const t = Date.now() - n * 1000, d = srsLoad(), ks = Object.keys(d).filter(k => k.startsWith('en:')).slice(0, 40); ks.forEach(k => { d[k].reps = 3; d[k].st = 'review'; }); srsSave(d); srsRevlogSave(Array.from({ length: n }, (_, i) => [ks[i % 40], t + i * 1000, 2, 2, 4, 3000])); }, n);
      const connect = (tok, repo) => p.evaluate(async ([tok, repo]) => { ghOpenSetup(); document.getElementById('gh-token').value = tok; document.getElementById('gh-repo').value = repo; await ghConnect(); return document.getElementById('gh-msg').textContent; }, [tok, repo]);
      const state = () => p.evaluate(() => ({ s: ghState(), on: !!ghConf(), card: ghCardHTML().replace(/<[^>]+>/g, ' '), n: srsRevlogLoad().length }));
      const last = () => { const k = Object.keys(G.files).filter(k => /\/\d{4}-\d\d-\d\d\.json$/.test(k)).sort().pop(); return k ? JSON.parse(G.files[k]) : null; };
      await seed(300);
      const no = [await connect('ghp_' + 'x'.repeat(36), 'moi/aprende-sauvegardes'), await connect('github_pat_' + 'z'.repeat(22), 'moi/aprende-sauvegardes'), await connect(TOK, 'moi/autre')];
      G.priv = false; no.push(await connect(TOK, 'moi/aprende-sauvegardes')); G.priv = true;
      ok('clé trop large, clé refusée, mauvais dépôt ou dépôt public : expliqué, rien n\'est envoyé', /tous tes dépôts/.test(no[0]) && /refusée/.test(no[1]) && /introuvable/.test(no[2]) && /public/.test(no[3]) && !G.puts && !(await state()).on, JSON.stringify(no));
      await p.evaluate(() => localStorage.setItem('srs_data_backup_sm2', '{"vieux":1}'));
      await connect('  ' + TOK + ' ', 'https://github.com/moi/aprende-sauvegardes.git');
      let s = await state(), d = last();
      const same = await p.evaluate(d => { const e = JSON.parse(JSON.stringify(buildProgressExport())); delete e.exported_at; delete d.exported_at; return Object.keys({ ...e, ...d }).filter(k => JSON.stringify(e[k]) !== JSON.stringify(d[k])).map(k => k + ' ' + JSON.stringify(e[k]).slice(0, 300) + ' <> ' + JSON.stringify(d[k]).slice(0, 300)); }, last());
      ok('première sauvegarde (dépôt vide) : tout y est, identique à « Exporter »', s.on && !same.length && d.srs_revlog.length === 300 && /300 révisions/.test(s.card) && /300 révisions/.test(G.msg), JSON.stringify(same) + JSON.stringify(s));
      const leak = await p.evaluate(tok => JSON.stringify(buildProgressExport()).includes(tok) || document.documentElement.outerHTML.includes(tok), TOK);
      ok('la clé ne sort jamais : ni sauvegarde, ni export, ni page ; vieille copie déplacée', !leak && !Object.values(G.files).some(b => b.includes(TOK)) && G.files['ordinateur/ancien-srs_data_backup_sm2.json'] + '' === '{"vieux":1}' && await p.evaluate(() => localStorage.getItem('srs_data_backup_sm2') === null));
      // rythme : rien de neuf → rien ; du neuf → au plus toutes les 30 min, ou 10 min en quittant
      const tick = (add, ago, leave) => p.evaluate(async ([add, ago, leave]) => { const L = srsRevlogLoad(); for(let i = 0; i < add; i++) L.push(['en:dial', Date.now(), 2, 2, 4, 1000 + i]); if(add) srsRevlogSave(L); const S = ghState(); S.at = Date.now() - ago * 60e3; crsSetJ(GH_STATE, S); await ghTick(leave); }, [add, ago, leave]);
      const c = []; let n0 = G.puts; for(const a of [[0, 999, false], [1, 5, false], [0, 12, true], [1, 12, false], [0, 31, false]]) { await tick(...a); c.push(G.puts - n0); n0 = G.puts; }
      ok('sauvegarde seule quand il y a du nouveau, sans insister', c.join() === '0,0,1,0,1' && last().srs_revlog.length === 302, c.join());
      G.files[Object.keys(G.files).find(k => /^\w+\/\d{4}-\d\d-\d\d\.json$/.test(k))] = Buffer.from('{"autre":1}'); await tick(1, 40, false); s = await state();
      ok('fichier modifié ailleurs entre-temps : repris tout seul', !s.s.err && last().srs_revlog.length === 303, JSON.stringify(s));
      const errs = []; for(const f of ['net', 500, 401, 403]) { G.fail = f; await p.evaluate(() => { const S = ghState(); delete S.err; crsSetJ(GH_STATE, S); }); await tick(1, 40, false); errs.push((await state()).s.err); } n0 = G.log.length; await tick(1, 40, false); const calm = G.log.length === n0; G.fail = 0;
      ok('panne, clé expirée : message clair, dernière sauvegarde affichée, pas d\'acharnement', /connexion/.test(errs[0]) && /répond pas/.test(errs[1]) && /expiré/.test(errs[2]) && /écrire/.test(errs[3]) && calm && /Dernière/.test((await state()).card) && p.errs.length === 0, JSON.stringify(errs) + p.errs.join());
      // progression perdue sur l'appareil : la bonne sauvegarde n'est pas écrasée
      await p.evaluate(() => { const S = ghState(); delete S.err; crsSetJ(GH_STATE, S); }); await tick(0, 40, false); const full = last().srs_revlog.length; n0 = G.puts;
      await seed(20); await tick(0, 40, false); s = await state();
      ok('progression qui rétrécit : la sauvegarde complète est protégée', G.puts === n0 && s.s.err === 'reduit' && last().srs_revlog.length === full && /rétréci/.test(s.card), JSON.stringify(s));
      await p.evaluate(() => { const S = ghState(); delete S.err; S.n = 5; crsSetJ(GH_STATE, S); const d = srsLoad(); Object.keys(d).forEach((k, i) => { if(i > 3) d[k].reps = 0; }); srsSave(d); }); n0 = G.puts; await tick(1, 40, false);
      ok('même protection si ce sont les cartes qui ont disparu', G.puts === n0 && (await state()).s.err === 'reduit');
      // nouveau téléphone : tout est vide, on recolle la clé
      await p.evaluate(() => localStorage.clear()); await p.close(); p = await boot(); await seed(5);
      await connect(TOK, 'moi/aprende-sauvegardes'); s = await state();
      const rest = await p.evaluate(() => Object.values(srsLoad()).filter(c => c.reps > 0).length);
      ok('nouveau téléphone : la progression revient toute seule et s\'ajoute à celle d\'ici', s.n === full + 5 && rest >= 40 && !p.asked && last().srs_revlog.length === full + 5, JSON.stringify({ s, full, rest }));
      const old = Object.keys(G.files).find(k => /^\w+\/\d{4}-\d\d-\d\d\.json$/.test(k)); G.files['iphone/2026-01-02.json'] = Buffer.from(JSON.stringify({ ...JSON.parse(G.files[old]), srs_revlog: JSON.parse(G.files[old]).srs_revlog.slice(0, 200) }));
      await p.evaluate(() => ghRestore('iphone/2026-01-02.json')); await p.waitForTimeout(300); s = await state(); const paused = await p.evaluate(() => [fuOn(), /pause/.test(ghCardHTML())].join());
      ok('restaurer : l\'ancien état revient, l\'actuel est mis de côté, la fusion attend', s.n === 200 && paused === 'false,true' && /pause/.test(p.asked) && Object.keys(G.files).some(k => /avant-restauration/.test(k)) && p.errs.length === 0, JSON.stringify({ s, paused }) + p.errs.join(' | '));
      await p.evaluate(() => fuResume()); await p.waitForTimeout(500); s = await state();
      ok('reprendre la fusion : tout est de nouveau là', s.n === full + 5 && await p.evaluate(() => fuOn()), JSON.stringify(s));
      await p.evaluate(() => ghOpenRestore()); await p.waitForTimeout(200);
      const rows = await p.evaluate(() => [...document.querySelectorAll('#gh-list .gh-row')].map(b => b.textContent));
      await p.reload(); await p.waitForTimeout(800); const again = await state();
      ok('liste des sauvegardes, et tout tient après un redémarrage', rows.length === 3 && again.on && again.n === full + 5 && !(await p.evaluate(() => ghCardHTML())).includes('⚠️'), JSON.stringify({ rows, again }));
      if(process.env.APRENDE_SHOT) {
        await p.evaluate(() => { openSettingsModal(); document.getElementById('gh-card').scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(600); await p.screenshot({ path: process.env.APRENDE_SHOT + '-card.png' });
        await p.evaluate(() => { ghOpenSetup(); }); await p.waitForTimeout(600); await p.screenshot({ path: process.env.APRENDE_SHOT + '-setup.png' });
        await p.evaluate(() => { ghOpenRestore(); }); await p.waitForTimeout(600); await p.screenshot({ path: process.env.APRENDE_SHOT + '-list.png' });
      }
      await ctx.close();
    }
    if(want('fusion')) {
      console.log('\nFusion entre deux appareils');
      const G = { files: {}, priv: true, fail: 0, puts: 0, log: [] }, DAY = 864e5;
      // horloge réglable, la même pour les deux appareils
      const clock = () => { const R = Date, off = () => +(sessionStorage.getItem('__off') || 0); window.Date = class extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + off()); } static now() { return R.now() + off(); } }; };
      const device = async (ua, w, h) => { const c = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', ...(ua ? { userAgent: ua } : {}) }); await c.route(/googleapis/, x => x.abort()); await c.addInitScript(clock); await c.route('https://api.github.com/**', fakeGitHub(G, TOK)); const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(base + '/index.html'); await ready(p); return p; };
      const ready = async p => { await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(500); await p.evaluate(() => crsCloseModal()); };
      const join = p => p.evaluate(async tok => { ghOpenSetup(); document.getElementById('gh-token').value = tok; document.getElementById('gh-repo').value = 'moi/aprende-sauvegardes'; await ghConnect(); return (document.getElementById('gh-msg') || {}).textContent; }, TOK);
      const sync = p => p.evaluate(async () => { for(let i = 0; _ghBusy && i < 100; i++) await new Promise(ok => setTimeout(ok, 50)); let r; for(let i = 0; i < 20 && !(r = await fuSync({ pull: true, push: true })) && !fuLoad().err; i++) await new Promise(ok => setTimeout(ok, 100)); return r ? r.n : 'échec : ' + fuLoad().err; });
      // réviser pour de vrai : une carte précise, une note
      const grade = (p, list) => p.evaluate(list => { for(const [k, g, min] of list) { const T = Date.now; if(min) { const at = T() + min * 6e4; Date.now = () => at; } try { currentLang = k.startsWith('es:') || k.startsWith('conj:') ? 'es' : 'en'; srsState.lang = currentLang; srsState.revealed = true; srsState.conjGood = true; srsState.currentCard = { key: k, word: k.split(':').pop(), lang: currentLang }; srsGrade(g); } finally { Date.now = T; } } }, list);
      const snap = p => p.evaluate(() => { const pick = d => Object.fromEntries(Object.entries(d).filter(([, c]) => c.reps > 0).sort(([a], [b]) => a < b ? -1 : 1).map(([k, c]) => [k, [c.reps, c.st, c.interval, Math.round(c.due / 1000), +(c.s || 0).toFixed(3), +(c.d || 0).toFixed(3), c.lapses || 0, !!c.pzOn]]));
        return { log: srsRevlogLoad().map(r => r.join('|')).join('\n'), srs: pick(srsLoad()), xc: pick(xcLoad()), conj: pick(conjLoad()), gram: pick(gramLoad()), xp: [localStorage.es_xp, localStorage.ln_xp, localStorage.en_xp].map(x => +x || 0).join(), hero: [rpg.lvl, rpg.xp, rpg.gold, rpg.streak, rpg.streakDay, rpg.hp].join(), pw: pwLoad().map(x => x.w).sort().join(), or: orLoad().map(r => r.theme).join(), prog: JSON.stringify(crsJ('crs_prog', {})), regs: JSON.stringify([['es', 'en', 'ln'].map(l => [srsNewPerDay(l), xcPerDay('prod', l), xcPerDay('ecoute', l), srsCatchupState(l) === 'off']), conjPerDay(), gramPerDay(), conjUstedes(), srsSmoothCap(), dgGet().target, conjStageRaw(), Object.entries(fuRegs()).filter(([k]) => /^c1/.test(k)).sort()]), badges: crsJ('stories_done', []).slice().sort().join(), dg: JSON.stringify((dgGet().langSessions || {})[dgToday()] || {}), due: srsDueCount('en') + ',' + srsDueCount('es') }; });
      const diff = (a, b) => Object.keys(a).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => k + ' : ' + JSON.stringify(a[k]).slice(-140) + ' <> ' + JSON.stringify(b[k]).slice(-140)).join('\n');
      const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
      const A = await device(IPHONE, 390, 844), B = await device('', 1440, 900);

      // l'iPhone a déjà une progression ; le PC est neuf
      const K = await A.evaluate(() => { const d = srsLoad(); return ['en', 'es'].flatMap(l => Object.keys(d).filter(k => k.startsWith(l + ':') && !srsHidden(k, d[k], d)).slice(0, 30)); });
      await A.evaluate(K => { const now = Date.now(), d = srsLoad(), L = []; K.forEach((k, i) => { let c = { ...d[k] }; [30, 29, 22, 6].forEach((n, j) => { const t = now - n * 864e5 + i * 7000; c = srsNextState(c, j === 2 && i % 4 === 0 ? 0 : 2, k, t); L.push([k, t, j === 2 && i % 4 === 0 ? 0 : 2, j ? 2 : 0, c.interval, 4000]); }); d[k] = c; }); srsSave(d); srsRevlogSave(L.sort((a, b) => a[1] - b[1]));
        localStorage.setItem('en_xp', '5000'); localStorage.setItem('es_xp', '3000'); localStorage.setItem('srs_new_per_day_en', '13'); crsSetJ('crs_prog', { en: { 0: 6, 1: 3 } }); crsSetJ('stories_done', ['en_a']); pwAdd('zorglub', 'en', ''); pwAdd('blurgh', 'en', ''); orSave([{ d: '2026-12-20', t: now - 1000, lang: 'en', theme: 'Premier vocal', strengths: [] }]); rpgInit(); }, K);
      await A.waitForTimeout(50); const ma = await join(A), mb = await join(B); await B.waitForTimeout(1700); await sync(B); await sync(A); let a = await snap(A), b = await snap(B);
      const same0 = diff(a, b), kinds = Object.keys(G.files).map(k => k.replace(/-[a-z0-9]{4}\//, '-xxxx/').replace(/\d{4}-\d\d-\d\d/, 'J').replace(/\d{4}-\d\d\/\d\d/, 'M/J')).sort().join(' ');
      ok('nouvel ordinateur : tout arrive de l\'iPhone, sans question', !same0 && a.log.split('\n').length === 240 && a.xp === '3000,0,5000' && b.pw === 'blurgh,zorglub' && kinds === 'fusion/iphone-xxxx/M/J.json fusion/ordinateur-xxxx/M/J.json iphone/J.json ordinateur/J.json', [ma, mb, same0, kinds].join('\n'));
      ok('la clé n\'est dans aucun fichier', !Object.values(G.files).some(f => f.includes(TOK)));

      // chacun son tour
      const xp = s => s.xp.split(',').map(Number), steps = [];
      await grade(B, K.slice(0, 6).map(k => [k, 2])); await sync(B); steps.push(await sync(A)); await grade(A, K.slice(6, 9).map(k => [k, 3])); await sync(A); steps.push(await sync(B)); await sync(A); a = await snap(A); b = await snap(B);
      ok('chacun son tour : 6 révisions puis 3, identiques des deux côtés, XP compté une fois', !diff(a, b) && steps.join() === '6,3' && xp(a)[2] === 5000 + 6 * 10 + 3 * 15, steps + '\n' + diff(a, b) + '\n' + a.xp);
      let n0 = G.puts; for(let i = 0; i < 3; i++) { await sync(A); await sync(B); } const calm0 = G.puts - n0; n0 = G.puts; for(let i = 0; i < 3; i++) { await sync(A); await sync(B); }
      ok('rien de neuf : plus aucun envoi (pas de ping-pong)', G.puts === n0 && calm0 <= 2, calm0 + ' puis ' + (G.puts - n0));

      // chacun de son côté, sans connexion entre les deux : mêmes cartes, réglages, mots, leçons, minutes
      await grade(A, [...K.slice(10, 18).map((k, i) => [k, i % 3 ? 2 : 0]), ['conj:tener|presente', 2], ['prod:en:' + K[1].slice(3), 1]]);
      await A.evaluate(() => { { const l = pwLoad(); l.forEach(x => { x.t = l[0].t; }); } pwRemove(pwLoad().find(x => x.w === 'zorglub').t, 'zorglub'); pwAdd('frimp', 'es', ''); crsSetDone('en', 1, 5); dgAddTime(300, 'en'); c1Mark('listen', true); crsAddLangXP('en', 40); });
      await B.waitForTimeout(40); await grade(B, [...K.slice(14, 22).map(k => [k, 2, 3]), ['conj:tener|presente', 0, 3], ['conj:ser|presente', 2, 3]]);
      await B.evaluate(() => { pwAdd('snark', 'en', ''); srsSetNewPerDay(4, 'en'); crsSetDone('es', 0, 2); dgAddTime(120, 'en'); crsAddLangXP('en', 60); crsSetJ('stories_done', [...crsJ('stories_done', []), 'en_b']); orSave([...orLoad(), { d: '2026-12-27', t: Date.now(), lang: 'en', theme: 'Vocal du PC', strengths: [] }]); });
      const before = await snap(A), xa = xp(before)[2], xb = xp(await snap(B))[2], x0 = xp(a)[2]; await sync(A); await sync(B); await sync(A); a = await snap(A); b = await snap(B);
      const same = K.slice(14, 18).map(k => a.srs[k][0] - 4), truth = await A.evaluate(ks => ks.every(k => { const L = srsRevlogLoad().filter(r => r[0] === k); let c = { reps: 0, interval: 0, due: 0, st: 'new', ef: 2.5 }; L.forEach(r => { c = srsNextState(c, r[2], k, r[1]); }); const m = srsLoad()[k]; return c.reps === m.reps && c.interval === m.interval && Math.abs(c.s - m.s) < .01 && (c.lapses || 0) === (m.lapses || 0); }), K);
      ok('chacun de son côté : rien de perdu, les deux finissent identiques', !diff(a, b) && a.log.split('\n').length === 249 + 10 + 10, diff(a, b) + '\n' + a.log.split('\n').length);
      ok('même carte révisée des deux côtés : les deux révisions comptent, comme si tout avait été fait à la suite', same.join() === '2,2,2,2' && truth && a.conj['conj:tener|presente'][0] === 2, same + ' ' + truth + ' ' + JSON.stringify(a.conj));
      ok('XP additionné, mots réunis (le mot supprimé ne revient pas), réglages, leçons, minutes et rapports transmis', xp(a)[2] === x0 + (xa - x0) + (xb - x0) && a.pw === 'blurgh,frimp,snark' && /^\[\[\[20,8,8,false\],\[17,/.test(a.regs) && /listen",true/.test(b.regs) && a.prog === '{"en":{"0":6,"1":5},"es":{"0":2}}' && a.dg === '{"en":420}' && a.or === 'Premier vocal,Vocal du PC' && a.badges === 'en_a,en_b', JSON.stringify({ x0, xa, xb, xp: a.xp, pw: a.pw, prog: a.prog, dg: a.dg, or: a.or, b: a.badges }) + a.regs);

      // annuler après l'envoi
      await grade(B, [[K[25], 0]]); await sync(B); await sync(A); const had = (await snap(A)).srs[K[25]][0]; await B.evaluate(() => srsUndo()); await B.waitForTimeout(350); await grade(A, [[K[26], 2]]); await sync(B); await sync(A); await sync(B); a = await snap(A); b = await snap(B);
      ok('réponse annulée après l\'envoi : annulée aussi sur l\'autre appareil', had === 5 && a.srs[K[25]][0] === 4 && a.srs[K[26]][0] === 5 && !diff(a, b) && a.log.split('\n').length === 270, had + '\n' + diff(a, b));

      // réseau capricieux
      await grade(A, [[K[27], 2]]); let x1 = xp(await snap(A))[2]; G.lose = 1; const r1 = await sync(A), r2 = await sync(A); await sync(B); a = await snap(A); b = await snap(B);
      ok('réponse de GitHub perdue : renvoyé sans compter l\'XP deux fois', /connexion/.test(r1) && r2 === 0 && xp(b)[2] === x1 && !diff(a, b), r1 + ' ' + r2 + '\n' + diff(a, b));
      G.race = 2; await grade(A, [[K[28], 2]]); const r3 = await sync(A); G.race = 0; const bad = Object.keys(G.files).find(k => /^fusion\/iphone/.test(k)), keepf = G.files[bad]; G.files[bad] = Buffer.from('{"app":"aprende","v":1,"z":"abîmé"}'); const r4 = await sync(B); G.files[bad] = keepf; const r5 = await sync(B);
      G.files['fusion/iphone-zzzz/' + (await A.evaluate(() => dayKeyOf().replace(/-(\d\d)$/, '/$1'))) + '.json'] = Buffer.from('{"app":"aprende","v":99,"z":""}'); const r6 = await sync(B); delete G.files[Object.keys(G.files).find(k => /zzzz/.test(k))];
      ok('deux envois au même moment, fichier abîmé, version plus récente : géré sans rien casser', r3 === 0 && r4 === 0 && r5 === 1 && /plus récente/.test(r6) && !diff(await snap(A), await snap(B)), [r3, r4, r5, r6].join(' | ') + '\n' + diff(await snap(A), await snap(B)));

      // trois jours sur l'iPhone seulement, puis retour sur le PC resté éteint
      const go = async (p, d) => { await p.evaluate(d => sessionStorage.setItem('__off', d), d * DAY); };
      await B.goto('about:blank');
      for(let d = 1; d <= 3; d++) { await go(A, d); await A.reload(); await ready(A); await A.waitForTimeout(700); await grade(A, K.slice(d * 5, d * 5 + 5).map(k => [k, 2])); await A.evaluate(() => rpgSync(true)); await sync(A); }
      a = await snap(A); await B.goto(base + '/index.html'); await go(B, 3); await B.reload(); await B.waitForFunction(() => typeof fuLoad === 'function' && _ghBusy === false && fuLoad().pull > Date.now() - 60e3, null, { timeout: 9000 }).catch(() => {}); await B.waitForTimeout(300); b = await snap(B);
      const lost = await B.evaluate(() => rpg.log.filter(x => /Série perdue|K\.O/.test(x)).length), lostA = await A.evaluate(() => rpg.log.filter(x => /Série perdue|K\.O/.test(x)).length);
      ok('PC rouvert après 3 jours : à jour dès l\'ouverture, ni série perdue ni dégâts à tort', !diff(a, b) && lost === lostA && +a.hero.split(',')[3] >= 4, diff(a, b) + '\n' + a.hero + ' ' + lost + '/' + lostA);
      // hors connexion trois jours, avec des révisions des deux côtés
      G.fail = 'net'; for(let d = 4; d <= 6; d++) { await go(B, d); await B.reload(); await ready(B); await grade(B, K.slice(30 + d, 36 + d).map(k => [k, 2])); await B.evaluate(() => rpgSync(true)); } G.fail = 0;
      await go(A, 6); await A.reload(); await ready(A); await grade(A, K.slice(33, 39).map(k => [k, 0])); await sync(A); const got = await sync(B); await sync(A); await sync(B); a = await snap(A); b = await snap(B);
      ok('trois jours hors connexion : 18 révisions rattrapées, puis identiques, la série tient', !diff(a, b) && got === 6 && await A.evaluate(() => srsRevlogLoad().filter(r => r[1] > Date.now() - 4 * 864e5).length) === 29 && +a.hero.split(',')[3] >= 7, got + '\n' + diff(a, b) + '\n' + a.hero);

      // pendant qu'on révise : la carte affichée et ce qu'on a écrit ne bougent pas
      await B.evaluate(() => { crsCloseModal(); openSRS('en'); srsSetType('mine'); }); await B.waitForTimeout(300); const cur = await B.evaluate(() => { srsReveal(); return srsState.currentCard && srsState.currentCard.key; }); await grade(A, [[K[2], 2], [K[3], 2]]); await sync(A); await sync(B);
      const mid = await B.evaluate(() => [srsState.currentCard.key, srsState.revealed].join()); await B.evaluate(() => srsGrade(2)); await B.waitForTimeout(400); await sync(B); await sync(A);
      ok('fusion pendant une révision : la carte affichée ne bouge pas', mid === cur + ',true' && !diff(await snap(A), await snap(B)), cur + ' ' + mid + '\n' + diff(await snap(A), await snap(B)));
      // le rythme : en quittant l'appli, au retour, à l'ouverture ; jamais pour rien
      const tick = (p, ev, ago) => p.evaluate(async ([ev, ago]) => { for(let i = 0; _ghBusy && i < 100; i++) await new Promise(ok => setTimeout(ok, 50)); if(ago) { const F = fuLoad(); F.pull -= ago * 6e4; F.push -= ago * 6e4; fuSave(F); } const r = await fuTick(ev || undefined); return r ? (r.sent ? 'envoyé ' : '') + (r.n || 0) : 'rien'; }, [ev, ago]);
      await sync(A); await sync(B); await sync(A); await sync(B); const beat = [await tick(A), await tick(A, 'hide')]; await grade(A, [[K[6], 2]]); beat.push(await tick(A), await tick(A, 'hide'), await tick(A, 'hide'), await tick(B), await tick(B, 'show', 1)); await grade(B, [[K[7], 2]]); beat.push(await tick(B, '', 3), await tick(A, '', 5)); await sync(B); await sync(A);
      ok('rythme : envoi en quittant l\'appli, lecture au retour, rien si rien n\'a changé', beat.join(' · ') === 'rien · rien · rien · envoyé 0 · rien · rien · 1 · envoyé 0 · 1' && !diff(await snap(A), await snap(B)), beat.join(' · '));
      await A.evaluate(() => { const f = window.fetch; window.__no = 0; window.fetch = (u, o) => { if(o && o.keepalive) { window.__no++; return Promise.reject(new TypeError('Load failed')); } return f(u, o); }; }); await grade(A, [[K[8], 2]]); const plain = await tick(A, 'hide'), tried = await A.evaluate(() => window.__no); await sync(B); await sync(A);
      ok('envoi « en quittant » refusé par le navigateur : envoi normal à la place', plain === 'envoyé 0' && tried === 1 && !diff(await snap(A), await snap(B)), plain + ' ' + tried);
      // deux onglets sur le PC : chacun voit ce que l'autre vient de faire
      const T = await B.context().newPage(); await T.goto(base + '/index.html'); await go(T, 6); await T.reload(); await ready(T); const l0 = await T.evaluate(() => srsRevlogLoad().length); await grade(B, [[K[4], 2]]); await T.waitForTimeout(150); await grade(T, [[K[5], 2]]); await B.waitForTimeout(150);
      const tabs = await B.evaluate(([x, y]) => [srsRevlogLoad().length, srsRevlogLoad().slice(-2).map(r => r[0]).join() === x + ',' + y].join(), [K[4], K[5]]); await T.close(); const s1 = await sync(B), s2 = await sync(A);
      ok('deux onglets ouverts : aucune révision perdue', tabs === (l0 + 2) + ',true' && !diff(await snap(A), await snap(B)), l0 + ' ' + tabs + ' ' + s1 + ' ' + s2 + '\n' + diff(await snap(A), await snap(B)));
      const unit = await A.evaluate(() => { const k = 'en:x', D = 864e5, t = Date.now(), none = new Set(), f = () => ({ reps: 0, st: 'new', due: 0, interval: 0 }), e = (q, g) => [q, g, 2, 0, 0], c0 = srsNextState(srsNextState(f(), 3, k, t - 9 * D), 2, k, t - 5 * D), h = [e(t - 9 * D, 3), e(t - 5 * D, 2)], o = {};
        const pz = { ...srsNextState(c0, 0, k, t - 1000), pz: t - 1000, pzN: 1, pzOn: true, st: 'review', due: t + 3 * D }, r = srsNextState(c0, 2, k, t - 5000); o.pause = [fuCard(k, pz, [...h, e(t - 1000, 0)], r, [...h, e(t - 5000, 2)], 0, none, f), fuCard(k, r, [...h, e(t - 5000, 2)], pz, [...h, e(t - 1000, 0)], 0, none, f)].every(c => c.pzOn && c.due === pz.due);
        const lm = { ...c0, due: t + 1, lm: t }; o.lm = fuCard(k, c0, h, lm, h, 0, none, f).due === t + 1 && fuCard(k, lm, h, c0, h, 0, none, f) === lm; o.first = fuCard(k, c0, h, undefined, [], 0, new Set(h.map(x => k + '|' + x[0])), f) === null; o.same = fuCard(k, c0, h, { ...c0 }, h, 0, none, f) === c0;
        o.streak = [[{ streak: 1, streakDay: '2026-12-27' }, { streak: 50, streakDay: '2026-12-26' }], [{ streak: 0, streakDay: '2026-12-20' }, { streak: 9, streakDay: '2026-12-27' }], [{ streak: 1, streakDay: '2026-12-27' }, { streak: 8, streakDay: '2026-12-24' }]].map(([a, b]) => fuStreak(a, b).streak + '/' + fuStreak(b, a).streak).join(); return o; });
      ok('carte en pause, carte avancée par une leçon, première révision annulée, séries', unit.pause && unit.lm && unit.first && unit.same && unit.streak === '51/51,9/9,1/1', JSON.stringify(unit));
      // la carte de Réglages, le résultat après un redémarrage et la place prise
      const front = await A.evaluate(async () => { openSettingsModal(); ghOpenSetup(); await new Promise(ok => setTimeout(ok, 100)); const b = document.getElementById('gh-go').getBoundingClientRect(), e = document.elementFromPoint(b.left + 9, b.top + 9), r = !!(e && e.closest('#gh-modal')); closeModal('gh-modal'); closeModal('settings-modal'); return r; });
      const card = await B.evaluate(() => ghCardHTML().replace(/<[^>]+>/g, ' ')); await A.reload(); await ready(A); await A.waitForTimeout(500); const kb = Math.max(...Object.entries(G.files).filter(([k]) => /^fusion/.test(k)).map(([, f]) => f.length)) / 1000;
      ok('état affiché dans Réglages, fenêtres dans le bon ordre, fichiers légers, aucune erreur', front && /Fusion\s+✅ À jour/.test(card) && /Avec : iPhone/.test(card) && kb < 60 && !diff(await snap(A), await snap(B)) && !A.errs.length && !B.errs.length, card + kb + ' ko ' + A.errs.concat(B.errs).join(' | '));

      // au hasard : 300 cartes, deux histoires qui se croisent ; les deux appareils doivent toujours tomber d'accord
      const rnd = await A.evaluate(() => {
        let seed = 7; const R = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); }, bad = []; let seq = 0, cross = 0;
        for(let i = 0; i < 300; i++) {
          const k = 'en:x' + i, t0 = Date.now() - 30 * 864e5, fresh = () => ({ ef: 2.5, interval: 0, reps: 0, due: 0, st: 'new', lang: 'en' }), play = (c, L) => { L.forEach(e => { c = srsNextState(c, e[1], k, e[0]); }); return c; };
          let t = t0; const step = () => { t += (1 + R(4000)) * 6e4; return [t, R(4), 0, 0, 0]; }, common = Array.from({ length: R(5) }, step), base = play(fresh(), common), mode = R(3), x = [], y = [];
          if(mode === 0) { for(let j = R(3); j-- > 0;) x.push(step()); for(let j = R(3); j-- > 0;) y.push(step()); } else for(let j = R(6); j-- > 0;) (R(2) ? x : y).push(step());
          const dead = new Set(), LA = common.concat(x), LB = common.concat(y), a = play(base, x), b = play(base, y);
          const u = mode === 2 && x.length ? x[x.length - 1] : null, a2 = u ? play(base, x.slice(0, -1)) : a, LA2 = u ? LA.slice(0, -1) : LA; if(u) dead.add(k + '|' + u[0]);   // A a annulé sa dernière réponse ; B l'avait déjà reçue
          const bL = u ? play(base, x.concat(y).sort((p, q) => p[0] - q[0])) : b, LBf = u ? common.concat(x, y).sort((p, q) => p[0] - q[0]) : LB;
          const onA = fuCard(k, a2, LA2, bL, LBf, 0, dead, fresh), onB = fuCard(k, bL, LBf, a2, LA2, 0, dead, fresh), want = new Set(LA2.concat(LBf).map(e => e[0]).filter(q => !dead.has(k + '|' + q))).size, sig = c => c && [c.reps, c.st, c.interval, c.due, (c.s || 0).toFixed(6), (c.d || 0).toFixed(6), c.lapses || 0].join();
          if((sig(onA) !== sig(onB) && onA.reps + onB.reps > 0) || (onA.reps || 0) !== want) bad.push([i, mode, sig(onA), sig(onB), want].join(' '));
          if(!u && (!x.length || !y.length || x[x.length - 1][0] < y[0][0] || y[y.length - 1][0] < x[0][0])) { seq++; const all = play(base, x.concat(y).sort((p, q) => p[0] - q[0])); if(all.reps && sig(all) !== sig(onA)) bad.push('suite ' + i); } else cross++;
          const again = fuCard(k, onA, [...new Map(LA2.concat(LBf).filter(e => !dead.has(k + '|' + e[0])).map(e => [e[0], e])).values()], bL, LBf, 0, dead, fresh); if(again.reps !== onA.reps) bad.push('relu ' + i + ' ' + again.reps + '/' + onA.reps);
        }
        return { bad, seq, cross };
      });
      ok('300 cartes au hasard : même résultat des deux côtés, et identique à une seule longue suite de révisions', !rnd.bad.length && rnd.seq > 60 && rnd.cross > 60, JSON.stringify(rnd).slice(0, 500));
      await A.context().close(); await B.context().close();

      if(process.env.APRENDE_BACKUP) {
        G.files = {}; const real = JSON.parse(fs.readFileSync(process.env.APRENDE_BACKUP, 'utf8')), P = await device(IPHONE, 390, 844), Q = await device('', 1440, 900);
        await P.evaluate(d => { importData(d, true); }, real); await join(P); const t0 = Date.now(); await join(Q); const ms = Date.now() - t0; let x = await snap(P), y = await snap(Q); const d0 = diff(x, y);
        const ks = Object.keys(x.srs).filter(k => /^e[ns]:/.test(k)).slice(100, 220); await grade(P, ks.slice(0, 80).map((k, i) => [k, i % 4])); await grade(Q, ks.slice(40, 120).map((k, i) => [k, 2, 1])); await sync(P); const t1 = Date.now(); const n = await sync(Q); const ms1 = Date.now() - t1; await sync(P); x = await snap(P); y = await snap(Q);
        const cost = await Q.evaluate(async () => { const o = {}, T = (n, f) => { const t = performance.now(); const r = f(); o[n] = Math.round(performance.now() - t); return r; }; const F = fuLoad(), B = T('préparer', () => fuBuild(fuScan(F))); T('contrôle', () => fuDirty()); const D = JSON.parse(JSON.stringify(B.D)); D.dev = 'iphone-test'; Object.values(D.h).forEach(L => L.forEach(e => { e[0] -= 5; })); T('fusionner', () => fuApply([fuView([D])])); T('fusionner, rien de neuf', () => fuApply([fuView([D])])); o['état (caractères)'] = localStorage.getItem('fusion').length; o.place = storePct() + ' %'; return o; });
        const kb = Object.entries(G.files).filter(([k]) => /^fusion/.test(k)).map(([, f]) => Math.round(f.length / 1000));
        ok(`ta vraie sauvegarde (${real.srs_revlog.length} révisions) : réunie sur un PC neuf, puis 80 + 80 révisions croisées`, !d0 && !diff(x, y) && n === 80 && x.log.split('\n').length === real.srs_revlog.length + 160 && !P.errs.length && !Q.errs.length, d0 + '\n' + n + '\n' + diff(x, y) + P.errs.concat(Q.errs).join(' | '));
        console.log(`      première réunion ${ms} ms, fusion suivante ${ms1} ms, fichiers ${kb.join(' et ')} ko · en ms : ${JSON.stringify(cost)}`);
        await P.context().close(); await Q.context().close();
      }
    }
    if(want('rappels')) {
      console.log('\nRappels de révision');
      const RP = require('../tools/rappels.js'), crypto = require('crypto');
      // exemple officiel de la RFC 8291
      const rfc = RP.encrypt('When I grow up, I want to be a watermelon', { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }, { key: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', salt: 'DGv6ra1nlYgDCS1FRnbzlw' }).toString('base64url');
      ok('chiffrement identique à l\'exemple officiel', rfc === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
      // qui reçoit quoi, et quand
      const rap = { p: 6, j: { '2026-12-27': { es: [66, 0], en: [0, 0], ln: [1, 1] }, '2026-12-28': { es: [66, 0], en: [136, 24], ln: [50, 5] } } }, D = { on: true, tz: 'Europe/Paris', h: { es: [9, 13, 18, 21], en: [9, 18], ln: [21] }, off: [] }, at = s => Date.parse(s + '+01:00');
      const got = (when, S, d) => { const P = RP.plan({ ...D, ...d }, 'x', rap, S || {}, at(when)); return [P.out.map(m => m.t + ' | ' + m.b), P.sent]; }, A = got('2026-12-27T17:53'), B = got('2026-12-27T18:40', { sent: { x: A[1] } }), C = got('2026-12-27T21:02'), E = got('2026-12-28T09:01'), late = got('2026-12-27T19:55'), gone = got('2026-12-27T20:05'), night = got('2026-12-27T22:55'), off = got('2026-12-28T09:01', {}, { off: ['en'] }), far = got('2027-01-04T09:01');
      ok('une notification par langue, seulement s\'il reste des cartes, une seule fois par créneau', A[0].join() === '🇪🇸 Espagnol : 66 cartes à faire | Environ 7 min' && !B[0].length && C[0].join() === '🇪🇸 Espagnol : 66 cartes à faire | Environ 7 min · dernier rappel du jour,🇨🇩 Lingala : 1 carte à faire | Nouvelle · environ 1 min · dernier rappel du jour' && E[0].join() === '🇪🇸 Espagnol : 66 cartes à faire | Environ 7 min,🇺🇸 Anglais : 136 cartes à faire | 112 à revoir · 24 nouvelles · environ 14 min' && late[0].length === 1 && !gone[0].length && !night[0].length && off[0].length === 1 && far[0].length === 2, JSON.stringify({ A, B, C, E, late, gone, off, far }));
      // de bout en bout : l'appli s'abonne et dépose ses réglages, la tâche GitHub lit, chiffre, envoie ; le « téléphone » déchiffre
      const G = { files: {}, priv: true, fail: 0, puts: 0, log: [] }, ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const auth = crypto.randomBytes(16);
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }); await ctx.route(/googleapis/, x => x.abort()); await ctx.route('https://api.github.com/**', fakeGitHub(G, TOK));
      await ctx.addInitScript(([p256dh, auth]) => {
        window.__perm = 'default'; window.__asked = 0; window.__sub = null; const N = function() {}; Object.defineProperty(N, 'permission', { get: () => window.__perm }); N.requestPermission = async () => { window.__asked++; return (window.__perm = window.__say || 'granted'); }; Object.defineProperty(window, 'Notification', { value: N, configurable: true }); window.PushManager = window.PushManager || function() {};
        const mk = k => ({ options: { applicationServerKey: k.buffer }, endpoint: 'https://push.example/' + (window.__n = (window.__n || 0) + 1), toJSON() { return { endpoint: this.endpoint, keys: { p256dh, auth } }; }, unsubscribe: async () => { window.__sub = null; } });
        const sw = new EventTarget(); sw.ready = Promise.resolve({ pushManager: { getSubscription: async () => window.__sub, subscribe: async o => (window.__sub = mk(o.applicationServerKey)) } }); sw.register = async () => ({ update: async () => {} }); Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
      }, [ua.getPublicKey().toString('base64url'), auth.toString('base64url')]);
      const boot = async u => { const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => d.accept()); await p.goto(base + '/index.html' + (u || '')); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(500); return p; };
      const p = await boot(); const card = () => p.evaluate(() => rpCardHTML().replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
      await p.evaluate(() => { openSettingsModal(); document.getElementById('rp-on').click(); }); await p.waitForTimeout(100); const nokey = await p.evaluate(() => [document.querySelector('.rp-card').textContent, window.__asked, document.getElementById('rp-on').checked]);
      await p.evaluate(async tok => { closeModal('settings-modal'); crsSetJ('gh_backup', { repo: 'moi/aprende-sauvegardes', token: tok }); const d = srsLoad(), now = Date.now(), L = []; ['es', 'en'].forEach(l => Object.keys(d).filter(k => k.startsWith(l + ':')).slice(0, l === 'es' ? 9 : 4).forEach((k, i) => { Object.assign(d[k], { reps: 3, st: 'review', interval: 4, s: 4, d: 6, due: now - 1e6, lr: now - 5 * 864e5 }); L.push([k, now - 5 * 864e5 + i, 2, 2, 4, 6000]); })); srsSave(d); srsRevlogSave(L.sort((a, b) => a[1] - b[1])); ['es', 'en', 'ln'].forEach(l => localStorage.setItem('srs_new_per_day_' + l, l === 'es' ? '3' : '0')); ['prod', 'ecoute'].forEach(k => ['es', 'en', 'ln'].forEach(l => localStorage.setItem(`xc_${k}_per_day_${l}`, '0'))); localStorage.setItem('conj_per_day', '0'); localStorage.setItem('gram_per_day', '0'); }, TOK);
      ok('sans dépôt privé : expliqué, rien n\'est demandé', /Sauvegarde et fusion/.test(nokey[0]) && nokey[1] === 0 && !nokey[2], JSON.stringify(nokey));
      // le compte : le même que dans Réviser, et rien ne bouge dans la séance en cours
      const cnt = await p.evaluate(() => { openSRS('es'); const s0 = JSON.stringify([srsState.lang, srsState.queue.map(e => e.key), srsState.currentCard.key, srsState.counts, srsState.typeCount, localStorage.srs_catchup_es, localStorage.srs_catchup_en]), t0 = Date.now(), f = rpForecast(3), days = Object.keys(f.j), same = s0 === JSON.stringify([srsState.lang, srsState.queue.map(e => e.key), srsState.currentCard.key, srsState.counts, srsState.typeCount, localStorage.srs_catchup_es, localStorage.srs_catchup_en]); return { f, same, time: Math.abs(Date.now() - t0) < 5000, screen: parseInt(document.getElementById('srs-counter').textContent, 10), day: days[0] === dayKeyOf(), n: days.length }; });
      ok('cartes restantes : le nombre affiché dans Réviser, sans déranger la séance', cnt.same && cnt.time && cnt.day && cnt.n === 3 && Object.values(cnt.f.j)[0].es[0] === cnt.screen && cnt.screen === 12 && Object.values(cnt.f.j)[0].en.join() === '4,0' && Object.values(cnt.f.j)[0].ln[0] === 0 && Object.values(cnt.f.j)[1].es[1] === 3, JSON.stringify(cnt));
      await p.evaluate(() => { openSettingsModal(); return rpToggle(true); }); const on = await card(), conf = () => { const k = Object.keys(G.files).find(k => /^rappels\/ordinateur-\w+\.json$/.test(k)); return k ? JSON.parse(G.files[k]) : null; }, c1 = conf();
      ok('activation : autorisation, abonnement et réglages déposés ; une ligne par langue', c1 && c1.on && c1.sub.endpoint === 'https://push.example/1' && c1.h.es.join() === '9,13,18,21' && c1.test > 0 && c1.jwk.d && /🇺🇸 Anglais 9 h · 13 h · 18 h · 21 h/.test(on) && /🇪🇸 Espagnol/.test(on) && /🇨🇩 Lingala/.test(on), JSON.stringify(c1) + on);
      const inbox = [], open1 = buf => { const salt = buf.subarray(0, 16), as = buf.subarray(21, 86), h = (s, k, i, n) => Buffer.from(crypto.hkdfSync('sha256', k, s, i, n)), ikm = h(auth, ua.computeSecret(as), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), as]), 32), d = crypto.createDecipheriv('aes-128-gcm', h(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), h(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12)), body = buf.subarray(86); d.setAuthTag(body.subarray(-16)); return JSON.parse(Buffer.concat([d.update(body.subarray(0, -16)), d.final()]).subarray(0, -1)); };
      let status = 201; const gh = fakeGitHub(G, 'jeton'), http = async (url, o) => { if(url.startsWith('https://push.example/')) { const T = o.headers.Topic; if(T !== undefined && (!/^[\w-]{1,32}$/.test(T) || T.length % 4 === 1)) return { status: 400, ok: false, text: async () => '{"reason":"BadWebPushTopic"}' }; if(!/^\d+$/.test(o.headers.TTL)) return { status: 400, ok: false, text: async () => '{"reason":"BadTtl"}' }; if(status === 500) return { status, ok: false, text: async () => 'panne' }; const [, t, k] = o.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/), [a, b, s] = t.split('.'), J = JSON.parse(Buffer.from(b, 'base64url')); inbox.push({ ...open1(o.body), ok: k === c1.pub && J.aud === 'https://push.example' && crypto.verify('sha256', Buffer.from(a + '.' + b), { key: crypto.createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: c1.jwk.x, y: c1.jwk.y }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')) }); return { status, ok: status < 300, text: async () => '' }; }
        let R; await gh({ request: () => ({ method: () => o.method, url: () => url, headers: () => ({ authorization: o.headers.Authorization, accept: o.headers.Accept }), postData: () => o.body }), fulfill: async r => { R = r; }, abort: async () => { throw new Error('réseau'); } }); return { status: R.status, ok: R.status < 300, json: async () => JSON.parse(R.body) }; };
      const job = async now => { inbox.length = 0; await RP.run({ GITHUB_REPOSITORY: 'moi/aprende-sauvegardes', GITHUB_TOKEN: 'jeton' }, http, now); return inbox.map(m => m.t + (m.ok ? '' : ' (signature refusée)')).join(' + '); }, noon = h => { const d = new Date(); d.setHours(h, 1, 0, 0); return d.getTime(); };
      const j1 = await job(noon(23)), puts = G.puts, j2 = await job(noon(23)), quiet = G.puts === puts; G.race = 2; const next = noon(9) + 864e5, j3 = await job(next), j4 = await job(next + 36e5);
      ok('de bout en bout : essai, puis un envoi par créneau, déchiffré et signé', j1 === '🇪🇸 Espagnol : 12 cartes à faire + 🇺🇸 Anglais : 4 cartes à faire' && j2 === '' && quiet && /Espagnol : \d+ cartes à faire \+ 🇺🇸 Anglais : 4 cartes/.test(j3) && j4 === '' && !G.files['rappels/envoye.json'].includes(TOK), JSON.stringify({ j1, j2, j3, j4 }));
      status = 500; const dayX = next + 9 * 36e5, f1 = await job(dayX), e1 = JSON.parse(G.files['rappels/envoye.json']).err; status = 201; const f2 = await job(dayX + 20 * 6e4), e2 = JSON.parse(G.files['rappels/envoye.json']).err;
      ok('envoi refusé : réessayé au passage suivant, puis l\'erreur s\'efface', f1 === '' && e1.status === 500 && e1.why === 'panne' && /Espagnol .* \+ 🇺🇸 Anglais/.test(f2) && !e2, JSON.stringify({ f1, e1, f2, e2 }));
      // réglages par langue
      await p.evaluate(() => { rpLang('en', false); rpHour('es', 9); rpHour('es', 11); }); await p.waitForTimeout(3300); const c2 = conf(), j5 = await job(next + 864e5), j6 = await job(next + 864e5 + 2 * 36e5);
      ok('chaque langue a ses heures et son interrupteur', c2.off.join() === 'en' && c2.h.es.join() === '11,13,18,21' && c2.h.ln.join() === '9,13,18,21' && j5 === '' && /^🇪🇸 Espagnol : \d+ cartes à faire$/.test(j6), JSON.stringify({ c2, j5, j6 }));
      // abonnement disparu, puis renouvelé à l'ouverture suivante
      status = 410; await job(next + 2 * 864e5 + 2 * 36e5); status = 201; const j7 = await job(next + 3 * 864e5 + 2 * 36e5); await p.evaluate(() => { window.__perm = 'granted'; return rpBoot(); }); const same = conf().sub.endpoint; await p.evaluate(() => { window.__sub = null; return rpBoot(); }); const moved = conf().sub.endpoint, j8 = await job(next + 4 * 864e5 + 2 * 36e5);
      ok('abonnement périmé : on n\'insiste pas, et il se renouvelle tout seul', j7 === '' && same === 'https://push.example/1' && moved === 'https://push.example/2' && /Espagnol/.test(j8), JSON.stringify({ j7, same, moved, j8 }));
      await p.evaluate(() => rpToggle(false)); await p.waitForTimeout(400); const c3 = conf(); await p.evaluate(() => { window.__say = 'denied'; return rpToggle(true); }); const no = await card();
      ok('désactivation : plus rien n\'est envoyé, clé et abonnement retirés ; refus expliqué', !c3.on && !c3.jwk && !c3.sub && await job(next + 5 * 864e5 + 2 * 36e5) === '' && /bloquées|accord/.test(no) && p.errs.length === 0, JSON.stringify(c3) + no + p.errs.join(' | '));
      const q = await boot('?reviser=en'), opened = await q.evaluate(() => [document.querySelector('.screen.active').id, srsState.lang, location.search].join()); await q.evaluate(() => { showScreen('lang-select'); const e = new Event('message'); e.data = { type: 'OPEN_SRS', lang: 'es' }; navigator.serviceWorker.dispatchEvent(e); }); await q.waitForTimeout(200);
      ok('toucher la notification ouvre Réviser dans la bonne langue, appli fermée ou ouverte', opened === 'screen-srs,en,' && await q.evaluate(() => [document.querySelector('.screen.active').id, srsState.lang].join()) === 'screen-srs,es' && q.errs.length === 0, opened + q.errs.join());
      if(process.env.APRENDE_SHOT) { await p.evaluate(() => { window.__say = 'granted'; window.__perm = 'granted'; const R = rpLoad(); R.on = true; R.off = []; rpSave(R); _rpOpen = 'es'; _rpMsg = ''; openSettingsModal(); document.querySelector('.rp-card').scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(400); await p.screenshot({ path: process.env.APRENDE_SHOT + '-rappels.png' }); }
      await ctx.close();
      // le service worker, pour de vrai : une notification poussée s'affiche avec sa langue
      const c4 = await browser.newContext({ permissions: ['notifications'] }), w = await c4.newPage(); await w.route(/googleapis/, x => x.abort()); await w.goto(base + '/index.html'); await w.evaluate(() => navigator.serviceWorker.ready.then(() => 1)); await w.reload(); await w.waitForTimeout(500);
      const wk = c4.serviceWorkers()[0], shown = await wk.evaluate(async () => {
        const got = [], wait = []; self.registration.showNotification = async (t, o) => { got.push([t, o.tag, o.data.lang, o.icon, o.renotify].join('|')); };
        [{ t: '🇪🇸 Espagnol : 12 cartes à faire', b: 'x', tag: 'rappel-es', lang: 'es' }, { t: '🇺🇸 Anglais : 4 cartes à faire', b: 'x', tag: 'rappel-en', lang: 'en' }].forEach(m => self.dispatchEvent(new PushEvent('push', { data: JSON.stringify(m) }))); self.dispatchEvent(new PushEvent('push')); await new Promise(r => setTimeout(r, 100));
        const e = new Event('notificationclick'); e.notification = { data: { lang: 'en' }, close() { got.push('fermée'); } }; e.waitUntil = x => wait.push(x); self.dispatchEvent(e); await Promise.all(wait).catch(() => {}); return got; });
      await w.waitForTimeout(500); const went = await w.evaluate(() => [document.querySelector('.screen.active').id, srsState.lang].join());
      ok('service worker : une notification par langue (étiquette et drapeau à elle), la toucher ouvre sa langue', shown.join() === '🇪🇸 Espagnol : 12 cartes à faire|rappel-es|es|img/drapeau-es.png|true,🇺🇸 Anglais : 4 cartes à faire|rappel-en|en|img/drapeau-en.png|true,¡Aprende!|rappel|||true,fermée' && went === 'screen-srs,en', JSON.stringify(shown) + went); await c4.close();
    }
    if(want('micro')) {
      console.log('\nS\'enregistrer et se comparer');
      // faux micro : 0,6 s de silence, 1,4 s de son, puis silence
      const rate = 48000, sec = 12, wav = Buffer.alloc(44 + rate * sec * 2); wav.write('RIFF', 0); wav.writeUInt32LE(36 + rate * sec * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(rate * sec * 2, 40);
      for(let i = Math.round(rate * .6); i < rate * 2; i++) wav.writeInt16LE(Math.round(9000 * Math.sin(i / rate * 2 * Math.PI * 300)), 44 + i * 2);
      const f = path.join(require('os').tmpdir(), 'aprende-micro-' + process.pid + '.wav'); fs.writeFileSync(f, wav);
      const b2 = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=' + f + '%noloop', '--autoplay-policy=no-user-gesture-required'] });
      try {
        const ctx = await b2.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', permissions: ['microphone'] });
        await ctx.addInitScript(() => {
          const L = window.__a = []; let t = 'auto'; Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { get type() { return t; }, set type(v) { t = v; L.push(v); } } });
          const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = c => { L.push('micro:' + t); if(window.__no) return Promise.reject(new DOMException('non', 'NotAllowedError')); return (window.__mute ? Promise.resolve(new AudioContext().createMediaStreamDestination().stream) : g(c)).then(s => (window.__s = s)); };
        });
        const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); await p.route(/googleapis/, r => r.abort());
        await p.goto(base + '/index.html'); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(500);
        const st = s => p.waitForFunction(s => _rc && _rc.st === s, s, { timeout: 8000 }), off = () => p.evaluate(() => window.__s.getTracks().every(t => t.readyState === 'ended'));
        const tap = x => p.evaluate(x => { crsCloseModal(); document.querySelector(x).click(); }, x);
        await p.evaluate(() => openPronSRS()); await p.waitForTimeout(400); await p.evaluate(() => { window.__a.length = 0; });
        await tap('#rec-box .rec-b'); await st('rec'); await p.waitForTimeout(3200); const live = await p.evaluate(() => document.getElementById('rec-time').textContent); await tap('#rec-box .rec-b.live'); await st('ok');
        const r = await p.evaluate(() => ({ me: +_rc.me.len.toFixed(2), nat: _rc.nat && +_rc.nat.len.toFixed(2), mic: window.__a.find(x => /micro/.test(x)), type: navigator.audioSession.type, rows: document.querySelectorAll('#rec-box canvas').length, hint: document.querySelector('.rec-m').textContent, drawn: [...document.querySelectorAll('#rec-box canvas')].every(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(v => v)) }));
        ok('enregistre, coupe les blancs et affiche les deux voix', /^[2-3] s$/.test(live) && r.me > 1.2 && r.me < 2 && r.nat > .4 && r.rows === 2 && r.drawn && /fois|Même|vite/.test(r.hint), JSON.stringify(r) + live);
        ok('le micro est coupé dès la fin, et la musique peut continuer', r.mic === 'micro:auto' && r.type === 'ambient' && await off(), JSON.stringify(r));
        const order = await p.evaluate(async () => { const o = []; recPlay('both'); for(let i = 0; i < 140; i++) { const w = _rc.on || ''; if(o[o.length - 1] !== w) o.push(w); if(o.length > 2 && !w) break; await new Promise(r => setTimeout(r, 60)); } return o.filter(Boolean).join(); });
        if(process.env.APRENDE_SHOT) { await p.evaluate(() => crsCloseModal()); await p.waitForTimeout(300); } if(process.env.APRENDE_SHOT) { await p.screenshot({ path: process.env.APRENDE_SHOT + '-rec.png' }); await p.evaluate(() => { fxSetTheme('dark'); recPaint(); }); await p.waitForTimeout(400); await p.screenshot({ path: process.env.APRENDE_SHOT + '-recd.png' }); }
        await p.evaluate(() => { voixSetMix(false); recPlay('me'); }); const solo = await p.evaluate(() => navigator.audioSession.type); await p.evaluate(() => voixSetMix(true));
        ok('lit la voix américaine puis la tienne, toutes seules', order === 'nat,me' && solo === 'playback', order + ' ' + solo);
        const next = await p.evaluate(() => { pronGrade(2); return [_rc === null, /M'enregistrer/.test(document.getElementById('rec-box').textContent)].join(); });
        await tap('#rec-box .rec-b'); await st('rec'); await p.evaluate(() => goHome()); const left = await off() && await p.evaluate(() => _rc === null);
        ok('phrase suivante ou écran quitté : enregistrement oublié, micro coupé', next === 'true,true' && left, next + left);
        await p.evaluate(() => { openPronSRS(); window.__no = true; }); await tap('#rec-box .rec-b'); await p.waitForTimeout(300); const no = await p.evaluate(() => document.getElementById('rec-box').textContent);
        await p.evaluate(() => { window.__no = false; window.__mute = true; }); await tap('#rec-box .rec-b'); await st('rec'); await p.waitForTimeout(700); await tap('#rec-box .rec-b.live'); await p.waitForTimeout(900); const mute = await p.evaluate(() => document.getElementById('rec-box').textContent);
        ok('micro refusé ou silence : expliqué, et on peut recommencer', /Micro refusé/.test(no) && /rien entendu/.test(mute) && /M'enregistrer/.test(mute) && p.errs.length === 0, JSON.stringify([no, mute]) + p.errs.join(' | '));
      } finally { await b2.close(); fs.unlinkSync(f); }
    }
    if(want('maj')) {
      console.log('\nDémarrage et mises à jour');
      const p = await open(browser, base);
      const r = await p.evaluate(async () => {
        const o = {}, wait = ms => new Promise(r => setTimeout(r, ms)), keep = cfBuild; let n = 0; cfBuild = l => { n++; return keep(l); };
        const d = srsLoad(); Object.keys(d).filter(k => k.startsWith('en:')).slice(0, 80).forEach((k, i) => { Object.assign(d[k], { reps: 4, st: 'review', interval: 5, s: 5, d: 6, lapses: i % 3, due: Date.now() - 1e6, lr: Date.now() - 6 * 864e5 }); }); srsSave(d); _cfCountCache = {};
        openSRS('en'); o.first = n; o.card = !!srsState.currentCard; await wait(1300); o.later = n; const b = document.getElementById('srs-confus-btn'); o.btn = b.style.display !== 'none' && /Mots confondus · \d/.test(b.textContent); o.count = _cfCountCache.en.n;
        srsRefresh(); o.again = n; cfBuild = keep; return o;
      });
      ok('Réviser s\'ouvre sans attendre les mots confondus ; le bouton arrive ensuite', r.first === 0 && r.card && r.later === 1 && r.again === 1 && r.btn === (r.count >= 3), JSON.stringify(r)); await p.close();
      // vraie mise à jour du service worker
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), q = await ctx.newPage(); q.errs = []; q.on('pageerror', e => q.errs.push(e.message)); await q.route(/googleapis/, x => x.abort());
      await q.goto(base + '/index.html'); await q.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 30000 }); await q.waitForTimeout(500);
      const first = await q.evaluate(() => !!document.getElementById('maj')); await q.reload(); await q.waitForTimeout(900); const calm = await q.evaluate(() => !!document.getElementById('maj'));
      serve.swNew = true; await q.evaluate(() => _swReg.update()); await q.waitForSelector('#maj', { timeout: 30000 }).catch(() => {});
      const bar = await q.evaluate(() => { const m = document.getElementById('maj'); if(!m) return null; const b = m.getBoundingClientRect(); return { t: m.textContent, fits: b.left >= 0 && b.right <= innerWidth }; });
      if(process.env.APRENDE_SHOT) await q.screenshot({ path: process.env.APRENDE_SHOT + '-maj.png' });
      if(bar) { await Promise.all([q.waitForNavigation(), q.evaluate(() => document.querySelector('#maj button').click())]); await q.waitForTimeout(900); }
      const after = await q.evaluate(async () => ({ bar: !!document.getElementById('maj'), boot: _appBooted, keys: await caches.keys() })); serve.swNew = false;
      ok('nouvelle version : annoncée une seule fois, installée d\'un toucher', !first && !calm && bar && /Nouvelle version/.test(bar.t) && bar.fits && !after.bar && after.boot && after.keys.length === 1 && /b$/.test(after.keys[0]) && q.errs.length === 0, JSON.stringify({ first, calm, bar, after }) + q.errs.join(' | '));
      await ctx.close();
    }
    if(want('ordinateur')) {
      console.log('\nVersion ordinateur');
      const p = await browser.newPage({ viewport: { width: 1440, height: 900 } }); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('dialog', d => { p.asked = d.message(); p.no ? d.dismiss() : d.accept(); }); await p.route(/googleapis/, x => x.abort());
      await p.goto(base + '/index.html'); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(700);
      await p.evaluate(() => { crsCloseModal(); const d = srsLoad(), now = Date.now(), L = []; ['en', 'es', 'ln'].forEach(l => Object.keys(d).filter(k => k.startsWith(l + ':')).slice(0, 25).forEach((k, i) => { Object.assign(d[k], { reps: 3, st: 'review', interval: 4, s: 4, d: 6, due: now - 1e6, lr: now - 5 * 864e5 }); L.push([k, now - 5 * 864e5 + i, 2, 2, 4, 5000]); })); srsSave(d); srsRevlogSave(L.sort((a, b) => a[1] - b[1])); });
      // aucun débordement, sur tous les formats et tous les grands écrans
      const bad = [];
      for(const [w, h] of [[1024, 700], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1440]]) {
        await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250);
        for(const [name, go] of [['accueil', "showScreen('lang-select')"], ['parcours', "openPath('en')"], ['jeux', "currentLang='en';tabGo('games')"], ['réviser', "openSRS('en');srsReveal()"], ['stories', "openStories('en')"], ['stats', "openStats('en')"], ['héros', 'openHero()'], ['boutique', 'openShop()'], ['prononciation', 'openPronSRS()'], ['leçon', "crsStart('en', 0, 1)"]]) {
          const r = await p.evaluate(async go => { crsCloseModal(); (0, eval)(go); dkPaint(true); await new Promise(r => setTimeout(r, 60)); crsCloseModal();
            const s = document.querySelector('.screen.active'), b = s.getBoundingClientRect(), nav = document.getElementById('dk-nav').getBoundingClientRect(), z = +getComputedStyle(document.body).zoom || 1, o = [];
            if(!dkOn()) o.push('inactif'); if(s.scrollWidth > s.clientWidth + 1) o.push('large ' + (s.scrollWidth - s.clientWidth)); if(b.left < nav.right - 2 || b.right > innerWidth || b.bottom > innerHeight || b.width < 380) o.push('hors cadre ' + [b.left, b.right, b.bottom, b.width].map(Math.round));
            if(document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight + 1) o.push('la page défile');
            const it = document.getElementById('dk-items'); if(innerHeight / z >= 850 && it.scrollHeight > it.clientHeight + 1) o.push('menu coupé');
            if(s.id === 'screen-srs') { const g = document.querySelector('.srs-grade-easy').getBoundingClientRect(), c = document.querySelector('#srs-stack .srs-card').getBoundingClientRect(), t = document.querySelector('.fx-tools').getBoundingClientRect(); if(!(g.height > 0 && g.bottom <= innerHeight && c.top >= 0 && c.height > 250)) o.push('carte ou boutons hors de vue'); if(g.right > t.left) o.push('réglages par-dessus'); }
            if(getComputedStyle(document.getElementById('crs-tabbar')).display !== 'none') o.push('double menu'); return o; }, go);
          if(r.length) bad.push(`${w}×${h} ${name} : ${r}`);
        }
      }
      ok('6 formats d\'écran, 10 écrans : rien ne déborde, la carte et ses 4 boutons toujours visibles', !bad.length, bad.join(' | '));
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.evaluate(() => { currentLang = 'es'; showScreen('lang-select'); dkPaint(true); }); await p.waitForTimeout(150);
      await p.keyboard.press('/'); await p.keyboard.type('afford'); await p.waitForTimeout(100); const res = await p.evaluate(() => [...document.querySelectorAll('#dk-res button')].map(b => b.textContent)); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
      const f = await p.evaluate(() => { const t = document.getElementById('crs-modal-box').textContent, on = document.getElementById('crs-modal').classList.contains('show'); crsCloseModal(); return on && /afford/.test(t); });
      const fr = await p.evaluate(() => { const q = document.getElementById('dk-q'); q.value = 'griffe'; dkSearch(); const n = [..._dkHits].map(x => x.w); q.value = 'zzzz'; dkSearch(); const none = document.getElementById('dk-res').textContent; q.value = ''; dkSearch(); return { n, none, hid: document.getElementById('dk-res').hidden }; });
      ok('recherche : « / », trois langues, dans les deux sens, Entrée ouvre la fiche', /🇺🇸afford/.test(res[0]) && f && fr.n.includes('claw') && /Aucun mot/.test(fr.none) && fr.hid, JSON.stringify({ res: res.slice(0, 3), f, fr }));
      const l = await p.evaluate(async () => { const w = () => new Promise(r => setTimeout(r, 200)), o = {}; dkGo('srs'); await w(); dkPick('en'); await w(); o.srs = [srsState.lang, _dkScreen, document.querySelector('.dk-l.on').dataset.l, document.getElementById('dk-rail').style.getPropertyValue('--at'), document.body.classList.contains('t-en')].join();
        dkGo('pron'); await w(); dkPick('es'); await w(); o.pron = _dkScreen + (document.getElementById('dk-items').textContent.includes('Prononciation') ? ' oui' : ' non'); showScreen('lang-select'); dkPaint(true); o.hero = document.querySelector('.dk-hero h1').textContent; o.cards = document.querySelectorAll('.dk-card').length; o.tiles = document.querySelectorAll('.dk-tile').length; o.rec = document.querySelectorAll('#dk-panel .dk-row').length; return o; });
      ok('changer de langue garde la rubrique, ou va au parcours si elle n\'existe pas', l.srs === 'en,screen-srs,en,2,true' && l.pron === 'screen-path non' && /espagnol/.test(l.hero) && l.cards === 3 && l.tiles === 4 && l.rec === 7, JSON.stringify(l));
      p.no = true; await p.evaluate(() => { currentLang = 'en'; crsStart('en', 0, 1); crs.i = 2; dkGo('stats'); }); const stay = await p.evaluate(() => _dkScreen); p.no = false; await p.evaluate(() => dkGo('stats')); await p.waitForTimeout(150);
      const left = await p.evaluate(() => [_dkScreen, crs === null, !!Object.keys(localStorage).find(k => /resume/.test(k))].join());
      ok('quitter une leçon par le menu : demandé, et la reprise est gardée', stay === 'screen-lesson' && left === 'screen-stats,true,true' && /reprendre/.test(p.asked || ''), stay + ' ' + left);
      const typed = await p.evaluate(async () => { openSRS('es'); srsState.queue = ['ser|presente', 'ser|futuro', 'tener|presente'].map(k => conjEntryByKey('conj:' + k)); srsRenderStack(); await new Promise(r => setTimeout(r, 500)); const c = [...document.querySelectorAll('#srs-stack .srs-card')].map(x => x.getBoundingClientRect()); return [c.length, Math.round(c[1].bottom - c[0].bottom), Math.round(c[0].height)]; });
      ok('carte à taper : la pile dépasse à peine sous la carte', typed[0] === 3 && typed[1] >= 0 && typed[1] < 30 && typed[2] >= 300, typed.join());
      // Windows n'a pas de drapeaux : on simule des lettres noires, la petite police doit prendre le relais ; ailleurs, elle n'est pas chargée
      const flags = await (async () => { const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }), w = await c.newPage(), asked = []; w.on('request', r => { if(/drapeaux\.woff2/.test(r.url())) asked.push(1); }); await w.route(/googleapis/, x => x.abort());
        await w.addInitScript(() => { const g = CanvasRenderingContext2D.prototype.getImageData; CanvasRenderingContext2D.prototype.getImageData = function(...a) { const r = g.apply(this, a); r.data.forEach((_, i) => { if(i % 4 < 3) r.data[i] = 0; }); return r; }; });
        await w.goto(base + '/index.html'); await w.waitForTimeout(1200); const r = await w.evaluate(() => [flagsNative(), [...document.fonts].some(f => /1F1E6/i.test(f.unicodeRange) && f.status === 'loaded')].join()); await c.close(); return r + ',' + (asked.length > 0); })();
      ok('drapeaux sous Windows : la petite police est chargée, et seulement là', flags === 'false,true,true' && await p.evaluate(() => flagsNative() && !document.getElementById('flags-font')), flags);
      await p.evaluate(() => showScreen('lang-select')); await p.setViewportSize({ width: 800, height: 900 }); await p.waitForTimeout(250);
      const small = await p.evaluate(() => [dkOn(), getComputedStyle(document.getElementById('dk-nav')).display, getComputedStyle(document.querySelector('.hub-logo')).display, getComputedStyle(document.querySelector('.screen.active')).position].join());
      await p.setViewportSize({ width: 1440, height: 900 }); await p.waitForTimeout(250); const again = await p.evaluate(() => { const a = dkOn(); dkSetOff(true); return a + ',' + dkOn(); }); await p.reload(); await p.waitForTimeout(700); const kept = await p.evaluate(() => { const a = dkOn(); dkSetOff(false); return a + ',' + dkOn(); });
      ok('fenêtre rétrécie : version téléphone ; réglage retenu', small === 'false,none,block,relative' && again === 'true,false' && kept === 'false,true' && p.errs.length === 0, JSON.stringify({ small, again, kept }) + p.errs.join(' | '));
      await p.close();
      const m = await open(browser, base), ph = await m.evaluate(() => [dkOn(), !!document.getElementById('dk-rail')].join()); ok('téléphone : rien ne change', ph === 'false,false', ph); await m.close();
    }
    if(want('voix')) {
      console.log('\nVoix par-dessus la musique');
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      // iPhone simulé : réglage audio de la page, lecteur et micro qui notent l'état au moment où ils démarrent
      await ctx.addInitScript(() => {
        const L = window.__log = []; let t = 'auto';
        Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { get type() { return t; }, set type(v) { t = v; } } });
        HTMLMediaElement.prototype.play = function() { L.push('voix:' + t); return Promise.resolve(); };
        window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { L.push('micro:' + t); if(window.__micKo) throw new Error('refusé'); setTimeout(() => this.onend(), 50); } };
      });
      const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
      await p.route(/googleapis/, r => r.abort());
      const go = async () => { await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(400); };
      await p.goto(base + '/index.html'); await go();
      const r = await p.evaluate(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms)), o = {}, L = window.__log, type = () => navigator.audioSession.type;
        o.start = type();
        L.length = 0; speakEN(Object.keys(AUDIO_MAP.en)[0]); crsSpeak('es', Object.keys(AUDIO_MAP.es)[0]); o.play = L.join();
        openPronSRS(); await wait(400); L.length = 0; pronRecord(); o.mic = L.join(); await wait(120); o.afterMic = type();
        window.__micKo = true; pronRecord(); o.micKo = type(); window.__micKo = false;
        openSettingsModal(); const c = document.getElementById('settings-voix-mix'); o.box = c.checked; c.click(); o.off = type();
        const b = c.closest('.notif-toggle').getBoundingClientRect(); o.fits = b.width >= 46 && b.right <= innerWidth;
        return o;
      });
      if(process.env.APRENDE_SHOT) { await p.evaluate(() => document.getElementById('settings-voix-mix').closest('.notif-toggle').scrollIntoView({ block: 'center' })); await p.screenshot({ path: process.env.APRENDE_SHOT }); }
      await p.reload(); await go();
      const s = await p.evaluate(() => { const o = [navigator.audioSession.type]; voixSetMix(true); o.push(navigator.audioSession.type); return o.join(); });
      // chaque phrase lue par l'appli a sa voix, ou attend dans la liste du PC (tools/voix_textes.json)
      const wait = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'voix_textes.json'), 'utf8')).filter(j => j.n).map(j => j.l + ':' + j.k);
      const v = await p.evaluate(wait => {
        const W = new Set(wait), o = { miss: [], n: 0 }, add = (l, t) => { const k = String(t).replace(/\(.*?\)/g, '').trim(); o.n++; if(!AUDIO_MAP[l][k] && !W.has(l + ':' + k)) o.miss.push(k); };
        Object.values(PRON_DATA).forEach(x => add('en', x[0]));
        GRAMMAR_EN.forEach(g => g.s.forEach(x => add('en', gramFill({ text: x[0], answers: [].concat(x[1]) }))));
        ['c1', 'delatin', 'connected', 'reactions', 'stress'].forEach(m => { for(let i = 0; i < 150; i++) add('en', natQuestion(m).speak); });
        for(const l of ['en', 'es']) Object.values(PHRASES2[l] || {}).forEach(x => add(l, x[0]));
        // bouton 🔊 de la deuxième phrase, au verso d'une carte qui a déjà bloqué
        const d = document.createElement('div'), L = window.__said = [], keep = crsSpeak; crsSpeak = (l, t) => L.push(l + ':' + t);
        d.innerHTML = lzBackHTML({ lang: 'en', word: 'for that matter', pzN: 1 }); document.body.append(d); d.querySelector('.spk').click(); d.remove(); crsSpeak = keep;
        o.said = L.join(); o.ln = lzPhSpk('ln', 'x'); return o;
      }, wait);
      ok('chaque phrase lue à voix haute a sa voix, ou attend dans la liste du PC', v.n > 1000 && v.miss.length === 0, JSON.stringify(v.miss.slice(0, 5)));
      ok('la deuxième phrase d\'une carte qui bloque s\'écoute', v.said === "en:I don't like coffee, or tea for that matter." && v.ln === '', JSON.stringify(v.said));
      ok('les voix se mélangent à la musique (anglais et espagnol)', r.start === 'ambient' && r.play === 'voix:ambient,voix:ambient', JSON.stringify(r));
      ok('le micro garde son mode, puis les voix se mélangent à nouveau (même si le micro est refusé)', r.mic === 'micro:auto' && r.afterMic === 'ambient' && r.micKo === 'ambient', JSON.stringify(r));
      ok('réglage « Voix par-dessus ma musique » : visible, coupé, puis retenu', r.box && r.fits && r.off === 'auto' && s === 'auto,ambient' && p.errs.length === 0, JSON.stringify(r) + s + p.errs.join(' | '));
      await ctx.close();
    }
    if(want('jour')) {
      console.log('\nJournée qui commence à 4 h');
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Paris', serviceWorkers: 'block' });
      const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
      await p.route(/googleapis/, r => r.abort());
      await p.clock.install({ time: new Date('2026-12-26T01:30:00+01:00') });
      await p.goto(base + '/index.html');
      await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.clock.runFor(1500);
      const r = await p.evaluate(() => {
        const T = s => new Date(s).getTime(), o = {};
        o.keys = [dayKeyOf(T('2026-12-26T03:59:59')), dayKeyOf(T('2026-12-26T04:00:00')), dayKeyOf(T('2027-01-01T02:00:00')), dayKeyOf()];
        // changements d'heure (29/03/2027 et 25/10/2026) : 23 h ou 25 h, mais toujours une journée par nom
        o.dst = []; for(const [a, n] of [['2027-03-25T12:00:00', 8], ['2026-10-22T12:00:00', 8]]) { let s = dayStart(T(a)); for(let i = 0; i < n; i++) { const e = dayAdd(s, 1); o.dst.push(new Date(s).getHours() === 4 && dayDiff(s, e) === 1 && dayStart(e - 1) === s && dayStart(e) === e); s = e; } }
        // carte due à 2 h ou à 23 h : faite pour la journée du 25 ; à 5 h : le 26
        const due = s => srsIsDue({ due: T(s) }); o.due = [due('2026-12-25T23:00:00'), due('2026-12-26T02:00:00'), due('2026-12-26T05:00:00')];
        o.cal = [srsCalendarDaysDiff(T('2026-12-26T02:00:00')), srsCalendarDaysDiff(T('2026-12-26T05:00:00'))];
        // quota : les nouvelles vues à 22 h comptent encore à 1 h 30
        srsRevlogSave([['en:a', T('2026-12-25T03:00:00'), 2, 0, 0, 10], ['en:b', T('2026-12-25T22:00:00'), 2, 0, 0, 10], ['en:c', T('2026-12-26T01:00:00'), 2, 0, 0, 10]]);
        o.intro = srsIntroducedToday('en');
        // série : l'ancien nom du jour (minuit) ne casse rien, une vraie journée manquée oui
        const st = (day, sd, n) => { rpg.day = day; rpg.streakDay = sd; rpg.streak = n; rpg.freezes = 0; rpg.rest = false; rpg.dayXP = 20; rpg.hp = 50; rpgSync(true); return [rpg.streak, rpg.streakDay]; };
        o.s1 = st('2026-12-26', '2026-12-26', 43);           // jour enregistré avec l'ancienne règle, à 1 h 30
        o.hp = rpg.hp >= 50;
        o.s2 = st('2026-12-25', '2026-12-25', 43);           // déjà actif dans cette journée
        o.s3 = st('2026-12-25', '2026-12-24', 43);           // séance de 1 h 30 : elle sauve la journée du 25
        o.s4 = st('2026-12-23', '2026-12-22', 43);           // deux jours manqués
        o.c1 = c1Day() === '2026-12-25' && rrToday() === '2026-12-25';
        return o;
      });
      const J = JSON.stringify;
      ok('à 3 h 59 on est encore la veille, à 4 h la journée change (heure d\'été comprise)', J(r.keys) === J(['2026-12-25', '2026-12-26', '2026-12-31', '2026-12-25']) && r.dst.every(Boolean), J(r));
      ok('cartes du jour, planning et quotas suivent la journée de 4 h', J(r.due) === J([true, true, false]) && J(r.cal) === J([0, 1]) && r.intro === 2 && r.c1, J(r));
      ok('série : le passage de minuit à 4 h ne la casse pas, une séance de nuit la sauve', J(r.s1) === J([43, '2026-12-26']) && r.hp && r.s2[0] === 43 && J(r.s3) === J([44, '2026-12-25']) && r.s4[0] === 1, J(r));
      await p.clock.setSystemTime(new Date('2026-12-26T04:00:05+01:00'));
      const r2 = await p.evaluate(() => { openStats('en'); return { key: dayKeyOf(), intro: srsIntroducedToday('en'), stats: document.getElementById('screen-stats').classList.contains('active') }; });
      ok('à 4 h passées : nouvelle journée, quota remis à zéro', r2.key === '2026-12-26' && r2.intro === 0 && r2.stats && p.errs.length === 0, J(r2) + p.errs.join(' | '));
      await ctx.close();
    }
    if(want('marathon')) {
      // 900 gestes au hasard (toujours les mêmes) sur 10 jours : noter, annuler, changer de carte, filtrer, changer de langue
      console.log('\nMarathon : 10 jours de révisions au hasard');
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Paris', serviceWorkers: 'block' });
      const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if(m.type() === 'error' && /SRS|FATAL|Erreur/i.test(m.text())) p.errs.push(m.text()); });
      await p.route(/googleapis/, r => r.abort());
      let t = new Date('2026-12-26T18:00:00+01:00').getTime();
      if(process.env.APRENDE_BACKUP) { let bk = JSON.parse(fs.readFileSync(process.env.APRENDE_BACKUP, 'utf8')); bk = bk.data || bk; const L = typeof bk.srs_revlog === 'string' ? JSON.parse(bk.srs_revlog) : bk.srs_revlog;   // jamais avant la dernière révision de la sauvegarde : elles compteraient comme « vues aujourd'hui »
        if(Array.isArray(L) && L.length) t = Math.max(t, L.reduce((m, r) => Math.max(m, r[1]), 0) + 864e5); }
      await p.clock.install({ time: t });
      await p.goto(base + '/index.html'); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active'));
      if(process.env.APRENDE_BACKUP) { const bk = JSON.parse(fs.readFileSync(process.env.APRENDE_BACKUP, 'utf8')); await p.evaluate(d => { for(const k in d) if(!['version', 'exported_at', 'app'].includes(k)) localStorage.setItem(k, typeof d[k] === 'string' ? d[k] : JSON.stringify(d[k])); }, bk.data || bk); await p.reload(); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); }
      await p.evaluate(() => { let s = 20261225; window._rnd = () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };   // mulberry32 : l'ancien tirage ne choisissait « grammaire » qu'en espagnol
        window._st = { n: 0, grades: 0, undo: 0, pauses: 0, gram: 0, conj: 0, bad: [], days: new Set() }; ['es', 'en'].forEach(l => localStorage.setItem('srs_catchup_' + l, 'off')); openSRS('en'); });
      for(let round = 0; round < 60; round++) {
        await p.evaluate(() => {
          const S = window._st, R = window._rnd, bad = m => { if(S.bad.length < 8) S.bad.push(`#${S.n} ${srsState.lang}/${srsState.typeFilter} ${m}`); };
          try { crsCloseModal(); } catch(e) {}
          if(document.getElementById('screen-srs').classList.contains('active') === false) openSRS('en');
          for(let i = 0; i < 15; i++) {
            S.n++; const x = R(), len = srsRevlogLoad().length, cur = srsState.currentCard && srsState.queue.length ? srsState.currentCard : null;
            if(x < .72 && cur) {
              const deck = srsDeckOf(cur.key);
              if(deck) { const inp = document.getElementById('conj-inp'); if(!inp) { bad('carte sans champ ' + cur.key); srsRefresh(); continue; }
                const good = R() < .6; inp.value = !good ? 'zzz' : cur.conj ? srsState.conjPrompt.answer : cur.gram ? srsState.gramPrompt.answers[0] : cur.word; deck.check(); if(cur.gram) S.gram++; if(cur.conj) S.conj++;
                if((cur.conj || cur.gram) && srsState.conjGood !== good) bad('correction fausse ' + cur.key); }
              else srsReveal();
              if(!srsState.revealed) { bad('non révélée ' + cur.key); continue; }
              const g = srsState.conjGood === false && deck ? Math.floor(R() * 2) : R() < (cur.key.length % 4 ? .15 : .85) ? 0 : 1 + Math.floor(R() * 3), before = !!(srsLoad()[cur.key] || {}).pzOn;
              srsGrade(g); if(srsRevlogLoad().length !== len + 1) bad('note non enregistrée ' + cur.key + ' ' + g);
              S.grades++; if(!deck && !before && srsLoad()[cur.key].pzOn) S.pauses++;
              srsRefresh();
            } else if(x < .78) { const u = srsState.undo.length; srsUndo(); if(u) { S.undo++; if(srsRevlogLoad().length !== len - 1) bad('annulation'); } }
            else if(x < .88) { const n = srsState.queue.length, k = cur && cur.key; srsSkip(); if(n > 1 && srsState.currentCard && srsState.currentCard.key === k) bad('autre carte = la même'); if(srsRevlogLoad().length !== len) bad('autre carte notée'); }
            else if(x < .96) { const T = ['', '', 'new', 'rev', 'mine', 'conj', 'gram', 'prod', 'ecoute']; srsSetType(T[Math.floor(R() * T.length)]); }
            else openSRS(['en', 'en', 'es', 'es', 'ln'][Math.floor(R() * 5)]);
            // toujours vrai
            const c = srsState.counts, all = [...srsState.queue, ...srsState.learnLater], known = conjKnown();
            if(new Set(srsState.queue.map(e => e.key)).size !== srsState.queue.length) bad('carte en double dans la file');
            if(c.newC + c.dueC !== srsState.typeCount.all) bad(`compteurs ${c.newC}+${c.dueC}≠${srsState.typeCount.all}`);
            if(srsState.typeFilter && srsState.undo.length < 1 && !all.every(srsTypeOk(srsState.typeFilter, srsState.lang))) bad('mauvais type');
            all.forEach(e => { if(e.lang !== srsState.lang) bad('mauvaise langue ' + e.key); if(e.conj && !conjOpen(e.tense, known)) bad('temps fermé ' + e.key); if(lzPaused(srsLoad()[e.key]) && srsState.undo.length < 1) bad('en pause mais proposée ' + e.key); });
            if((document.getElementById('srs-stack').textContent || '').includes('Erreur') && srsState.queue.length) bad('carte en erreur');
          }
          S.days.add(dayKeyOf());
        });
        t += [6, 25, 90, 60 * 14][round % 4] * 60000; await p.clock.setSystemTime(t); await p.clock.runFor(400);
      }
      const r = await p.evaluate(() => { const S = window._st, L = srsRevlogLoad(), d = srsLoad();
        const broken = Object.keys(d).filter(k => { const c = d[k]; return !(c.due > 0) || (c.reps && !(c.s > 0 && c.d >= 1 && c.d <= 10)) || !['new', 'learning', 'review', 'relearning', undefined].includes(c.st); });
        const mem = JSON.stringify(d) === localStorage.getItem('srs_data'); return { ...S, days: S.days.size, broken: broken.slice(0, 5), mem, sorted: L.slice(-200).every((r, i, a) => !i || r[1] >= a[i - 1][1]) }; });
      const J = JSON.stringify(r);
      ok(`${r.n} gestes, ${r.grades} cartes notées sur ${r.days} jours : rien d'incohérent`, r.bad.length === 0 && r.grades > 400 && r.days >= 8, J);
      ok(`toutes les fonctions ont servi (${r.undo} annulations, ${r.pauses} pauses, ${r.gram} grammaire, ${r.conj} conjugaison), données saines`, r.undo > 10 && r.pauses > 0 && r.gram > 10 && r.conj > 10 && r.broken.length === 0 && r.mem && r.sorted && p.errs.length === 0, J + p.errs.slice(0, 3).join(' | '));
      await ctx.close();
    }
    if(want('restaurer')) {
      console.log('\nSauvegarde puis restauration');
      const p = await open(browser, base); p.on('dialog', d => d.accept());
      const r = await p.evaluate(async () => {
        const now = Date.now(), wait = ms => new Promise(r => setTimeout(r, ms)), o = {};
        const d = srsLoad(), K = 'en:pall'; Object.assign(d[K], { reps: 9, st: 'review', interval: 33, s: 33, d: 5, lr: now, due: now + 33 * 864e5, pz: now - 9e8, pzN: 2 }); srsSave(d);
        srsRevlogSave([[K, now - 5, 2, 2, 33, 1000]]);
        gramSave({ 'gram:past_ago|0': { ...gramNewRec(), reps: 3, st: 'review', interval: 4, s: 4, d: 5, p: 1, due: now + 1e8, lr: now } }); localStorage.setItem('gram_per_day', '6'); conjSetKnown('presente', true);
        const file = new File([JSON.stringify(buildProgressExport())], 'aprende-progres.json');
        // autre état sur l'appareil, déjà en mémoire, puis restauration
        const e = srsLoad(); Object.assign(e[K], { reps: 1, interval: 1, pzN: 0 }); srsSave(e); srsRevlogSave([]); gramSave({}); localStorage.setItem('gram_per_day', '0'); localStorage.removeItem('conj_stage');
        localStorage.setItem('pending_words', JSON.stringify([{ w: 'dumpster', l: 'en', t: 1 }, { w: 'zzz inconnu', l: 'en', t: 2 }])); o.pend = buildProgressExport().pending_words.map(x => x.w).join();
        importProgress(file); await wait(900);
        const look = () => ({ iv: srsLoad()[K].interval, pzN: srsLoad()[K].pzN, disk: JSON.parse(localStorage.getItem('srs_data'))[K].interval, log: srsRevlogLoad().length, gram: (gramLoad()['gram:past_ago|0'] || {}).p, pd: gramPerDay(), act: conjActive().join() });
        o.a = look(); openSRS('en'); srsState.typeFilter = null; srsRefresh();
        // noter une carte après la restauration ne ramène pas l'ancien état
        const c = srsState.queue.find(x => !srsDeckOf(x.key)); srsState.forceKey = c.key; srsRefresh(); srsReveal(); srsGrade(2); await wait(400); o.b = look();
        return o;
      });
      const want1 = { iv: 33, pzN: 2, disk: 33, log: 1, gram: 1, pd: 6, act: 'preterito,perfecto' };
      ok('la restauration remet cartes, historique, grammaire et étapes', JSON.stringify(r.a) === JSON.stringify(want1), JSON.stringify(r));
      ok('mots en attente : ceux déjà intégrés quittent la liste à la sauvegarde', r.pend === 'zzz inconnu', JSON.stringify(r));
      ok('réviser après une restauration ne ramène pas l\'ancien état', JSON.stringify(r.b) === JSON.stringify({ ...want1, log: 2 }) && p.errs.length === 0, JSON.stringify(r) + p.errs.join(' | '));
      await p.close();
    }
    if(want('jumelles')) {
      console.log('\nCartes jumelles');
      const list = Object.entries(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'jumelles_ok.json'), 'utf8'))).map(([k, why]) => ({ l: k.slice(0, 2), w: k.slice(3).split(' | '), why }));
      const p = await open(browser, base);
      const r = await p.evaluate(list => { const d = srsLoad(), low = {}; Object.keys(d).forEach(k => { low[k.toLowerCase()] = k; });
        return list.map(x => { const ks = x.w.map(w => low[x.l + ':' + w]).filter(Boolean), hid = ks.filter(k => { const t = srsTwinOf(k, x.l, k.slice(3)); return t && d[t]; }); return { k: x.w.join('/'), n: ks.length, hid: hid.length, masked: /^masquée/.test(x.why) }; }); }, list);
      const port = await p.evaluate(() => { const d = srsLoad(); return ['en:fan-made port', 'en:unofficial port', 'en:on an unofficial port', 'en:to bestow (sth on sb)', 'en:to bestow', 'en:bestow', 'en:hold (verb)', 'en:hold (v/n)', 'es:si', 'es:si (sans accent)'].map(k => d[k] ? +srsHidden(k, d[k], d) : 'absente').join(); });
      ok('cas du 27/12 : « fan-made port » sort, ses deux voisines non', port === '0,1,1,0,1,1,0,1,0,1', port);
      const wrong = r.filter(x => x.masked ? x.n - x.hid > 1 : x.hid > 0);
      ok('chaque doublon connu ne sort qu\'une fois, chaque vraie paire garde ses deux cartes', wrong.length === 0 && r.length > 5, JSON.stringify(wrong));
      await p.close();
    }
    if(want('jumelles')) {
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}, day = 864e5, now = Date.now(), d = srsLoad(), M = 'en:to ship [sb]', T = 'en:to ship sb', F = 'en:fathom', FM = 'en:fathom [sth]';
        const known = due => ({ lang: 'en', reps: 5, st: 'review', interval: 40, s: 40, d: 5, lr: now - 20 * day, due, step: null });
        for(const k in d) if(d[k].reps) d[k].due = now + 90 * day; for(const k of [M, T, F, FM]) Object.assign(d[k] = d[k] || {}, known(now + 20 * day), { word: k.slice(3) }); srsSave(d);
        srsRevlogSave([]); ['prod', 'ecoute'].forEach(k => { localStorage.removeItem('xc_' + k + '_per_day_en'); localStorage.setItem('xc_' + k + '_per_day_en', '4'); });
        const x = due => ({ ...xcNewRec('ecoute:en:a'), reps: 3, st: 'review', interval: 9, s: 9, d: 5, lr: now - 10 * day, due });
        const ks = q => [...q.reviews, ...q.learnNow, ...q.learnLater, ...q.news].map(e => e.key);
        // cas du 25/12 : l'écoute de la jumelle est due, celle de la principale a été vue il y a 3 jours
        xcSave({ ['ecoute:' + T]: x(now - day), ['ecoute:' + M]: x(now + 30 * day), ['ecoute:' + F]: x(now - day) });
        const q = xcQueue('en', now); o.twin = ks(q).includes('ecoute:' + T); o.wait = q.waiting; o.kept = !!xcLoad()['ecoute:' + T];
        // jumelle seule (fathom) : elle continue, et la principale n'est pas ajoutée en double
        o.alone = q.reviews.some(e => e.key === 'ecoute:' + F); o.dbl = ks(q).includes('ecoute:' + FM); o.news = q.news.filter(e => xcBase('en', e.word) !== e.word).length;
        // une jumelle dont la date est passée n'est comptée nulle part
        const n0 = [srsDueCount('en'), rrTodo('en').due, c1EnStats().due]; d[T].due = now - 5 * day; srsSave(d); o.count = JSON.stringify([srsDueCount('en'), rrTodo('en').due, c1EnStats().due]) === JSON.stringify(n0);
        d[M].due = now - 5 * day; srsSave(d); o.main = srsDueCount('en') === n0[0] + 1; updateSRSDueBadges(); updateSidebarBadges();
        return o;
      });
      ok('écoute et production : une expression en deux écritures n\'est demandée qu\'une fois', !r.twin && r.wait === 0 && r.kept && r.alone && !r.dbl && r.news === 0, JSON.stringify(r));
      const r2 = await p.evaluate(() => {
        const d = srsLoad(), o = {}, hid = k => d[k] ? srsHidden(k, d[k], d) : 'absente';
        o.slash = [hid('es:despertar / despertarse'), hid('es:despertar'), hid('es:despertarse'), hid('es:hoy / hoy en día'), hid('es:hoy'), hid('en:stomach / belly'), hid('en:hold on / up / back / out')];
        // toute carte double masquée laisse au moins une carte visible pour le même mot
        o.lost = Object.keys(d).filter(k => srsHidden(k, d[k], d)).filter(k => { const t = srsTwinOf(k, d[k].lang, k.slice(3)); return srsHidden(t, d[t], d); });
        // écoute : jamais la même phrase pour deux cartes, et la phrase contient le mot quand une telle phrase existe
        const by = {}; Object.keys(d).filter(k => k.startsWith('en:') && !srsHidden(k, d[k], d)).forEach(k => { const x = xcListen('en', srsGetCardData('en', k.slice(3))); if(x) (by[x.text] = by[x.text] || []).push(k.slice(3)); });
        o.same = Object.entries(by).filter(e => e[1].length > 1); o.squat = xcListen('en', srsGetCardData('en', 'to squat')).text;
        return o;
      });
      ok('cartes doubles « a / b » : masquées si chaque mot a sa carte, aucun mot perdu', JSON.stringify(r2.slash) === JSON.stringify([true, false, false, false, true, false, false]) && r2.lost.length === 0, JSON.stringify(r2));
      ok('écoute : une phrase différente par carte, avec le mot dedans', r2.same.length === 0 && /squat/.test(r2.squat), JSON.stringify(r2));
      ok('une carte masquée n\'est comptée « à faire » nulle part', r.count && r.main && p.errs.length === 0, JSON.stringify(r) + p.errs.join(' | '));
      await p.close();
    }
    if(want('bloque')) {
      console.log('\nCartes qui bloquent : pause et atelier');
      const p = await open(browser, base);
      const r = await p.evaluate(async () => {
        const o = {}, day = 864e5, now = Date.now(), d = srsLoad(), K = 'en:pall';
        localStorage.setItem('gram_per_day', '0'); srsRevlogSave([]);
        const fresh = () => ({ lang: 'en', word: 'pall', fr: 'voile', reps: 4, st: 'review', interval: 5, s: 5, d: 7, lr: now - 5 * day, due: now - 1000, step: null, lapses: 1 });
        const only = c => { for(const k in d) if(k.startsWith('en:') && k !== K) d[k].due = now + 50 * day; d[K] = c; srsSave(d); };
        const card = () => srsLoad()[K], wait = () => new Promise(r => setTimeout(r, 380));
        const grade = async g => { srsState.forceKey = K; srsRefresh(); srsReveal(); const lab = document.getElementById('srs-int-0').textContent; srsGrade(g); await wait(); return lab; };
        only(fresh()); openSRS('en'); srsState.typeFilter = null;
        o.labels = []; for(let i = 0; i < 3; i++) o.labels.push(await grade(0));
        o.three = !card().pzOn && card().st === 'relearning';
        o.labels.push(await grade(0));
        const c = card(); o.paused = c.pzOn && c.pzN === 1 && c.st === 'review' && c.interval === 3 && Math.round((c.due - Date.now()) / day) === 3 && c.lapses === 2;
        o.toast = (document.querySelector('.toast, #toast') || {}).textContent || '';
        const q = srsBuildQueue('en').map(e => e.key); o.out = !q.includes(K) && !srsState.learnLater.some(e => e.key === K);
        o.first = lzList('en')[0].word === 'pall' && lzList('en')[0].paused && lzList('en')[0].fails === 4; lzUpdateBtn(); o.btn = document.getElementById('srs-leech-btn').textContent;
        // annuler : la carte revient exactement comme avant
        srsUndo(); await wait(); o.undo = !card().pzOn && !card().pzN && card().st === 'relearning' && srsRevlogLoad().length === 3;
        await grade(0); o.again = card().pzOn;
        // atelier : pause annoncée, deuxième phrase, test à trou sur la forme conjuguée, calendrier intact
        const due = card().due; lzOpen('en', ['pall']); const box = document.getElementById('crs-modal-box');
        o.study = box.textContent.includes('En pause') && box.textContent.includes(PHRASES2.en.pall[0]) && box.textContent.includes('Pour retenir');
        lzTest(); o.test = !!box.querySelector('.xc-gap') && !box.querySelector('.lz-cloze').textContent.includes('pall');
        document.getElementById('lz-inp').value = 'pall'; lzCheck(); o.right = lz.verdict === 'ok' && card().due === due; crsCloseModal();
        lzOpen('en', ['pall']); lz.items[0] = { ...lz.items[0], word: 'slither off', ph: lzPhrase('en', 'slither off') }; lzTest(); document.getElementById('lz-inp').value = 'slithered off'; lzCheck(); o.form = lz.verdict === 'ok'; crsCloseModal();
        // retour après la pause : étiquette, autre phrase et astuce au verso ; réussie = débloquée
        const b = card(); b.due = Date.now() - 1000; b.lr = Date.now() - 3 * day; srsSave(srsLoad()); srsState.currentCard = null; srsRefresh(); srsState.forceKey = K; srsRefresh();
        const top = document.querySelector('.srs-card.top'); o.back = top.textContent.includes('De retour') && top.textContent.includes(PHRASES2.en.pall[0]) && !!top.querySelector('.lz-ph-tip');
        srsReveal(); await wait(); { const b = top.getBoundingClientRect(), last = top.querySelector('.fx-fiche') || top.querySelector('.lz-ph-tip'), l = last.getBoundingClientRect(), g = document.getElementById('srs-grade-area').getBoundingClientRect(); o.fits = l.height > 0 && l.bottom <= b.bottom && g.top >= b.bottom - 2; }
        o.lab = document.getElementById('srs-int-0').textContent; srsGrade(2); await wait(); o.after = [card().pzOn, card().pzN, card().interval, card().st]; o.free = !card().pzOn && card().pzN === 1 && card().st === 'review' && card().interval >= 1;
        // deuxième blocage : 5 jours ; les échecs d'avant la première pause ne comptent plus
        const e = card(); e.pz = Date.now() - 1; srsSave(srsLoad()); for(let i = 0; i < 4; i++) await grade(0); o.second = card().pzN === 2 && card().interval === 5;
        // échecs vieux de plus de 14 jours : pas de pause
        only(fresh()); srsRevlogSave([20, 19, 18].map(x => [K, now - x * day, 0, 2, 0, 10])); await grade(0); o.old = !card().pzOn;
        // phrase trouvée dans une histoire, et aucune pour un mot absent
        o.story = !!lzPhrase('en', 'hotwire') && lzPhrase('en', 'zzzqqq') === null;
        const s = buildProgressExport().srs_data[K]; o.saved = !!s;
        // chaque deuxième phrase vise une vraie carte et contient la forme annoncée
        o.bad = []; for(const l in PHRASES2) for(const w in PHRASES2[l]) { const x = PHRASES2[l][w]; if(!srsLoad()[l + ':' + w] || x[0].split(x[2]).length !== 2 || !x[1]) o.bad.push(l + ':' + w); }
        return o;
      });
      const J = JSON.stringify(r);
      ok('au 4e échec la carte sort de la pile pour 3 jours, le bouton l\'annonce', r.three && r.paused && r.out && r.labels[3] === 'pause 3 j' && !r.labels.slice(0, 3).some(x => /pause/.test(x)), J);
      ok('elle passe en tête de l\'atelier ; annuler la remet comme avant', r.first && /en pause/.test(r.btn) && r.undo && r.again, J);
      ok('atelier : autre phrase et test à trou, sans toucher au calendrier', r.study && r.test && r.right && r.form, J);
      ok('retour avec astuce et autre phrase ; réussie, elle est débloquée ; 2e pause de 5 jours', r.back && r.fits && r.free && r.second && r.old && !/pause/.test(r.lab), J);
      ok('deuxièmes phrases : toutes liées à une vraie carte', r.bad.length === 0 && r.story && r.saved && p.errs.length === 0, J + p.errs.join(' | '));
      await p.close();
    }
    if(want('etapes')) {
      console.log('\nConjugaison espagnole par étapes');
      const p = await open(browser, base);
      const r = await p.evaluate(async () => {
        const o = {}, day = 864e5, now = Date.now(), wait = () => new Promise(r => setTimeout(r, 380));
        const log = l => { srsRevlogSave(l); };
        const T = q => [...new Set([...q.news, ...q.reviews, ...q.learnNow, ...q.learnLater].map(e => e.tense))].sort().join();
        localStorage.removeItem('conj_stage'); localStorage.setItem('conj_srs', '{}'); conjInvalidateCache(); localStorage.setItem('conj_per_day', '50'); log([]);
        o.start = conjActive().join(); o.news = T(conjQueue(now));
        // cartes déjà commencées à un temps fermé : gardées mais pas demandées
        const rec = t => ({ ...conjNewRec(), reps: 3, st: 'review', interval: 2, s: 2, d: 5, lr: now - 3 * day, due: now - day });
        conjSave({ [conjKey('ser', 'condicional')]: rec(), [conjKey('ser', 'preterito')]: rec() });
        const q = conjQueue(now); o.locked = q.reviews.length === 1 && q.reviews[0].tense === 'preterito' && q.waiting === 0 && !!conjLoad()[conjKey('ser', 'condicional')];
        // 11 justes sur 11 : pas assez ; 12 sur 15 : acquis ; 11 sur 15 : non ; les répétitions de la séance ne comptent pas
        const mk = (t, oks, kos, type = 2) => [...Array(kos).fill(0), ...Array(oks).fill(2)].map((g, i) => [conjKey('ser', t), now - day + i, g, type, 1, 10]);
        const chk = l => { localStorage.removeItem('conj_stage'); log(l); return conjStageCheck(); };
        o.rule = [chk(mk('presente', 11, 0)), chk(mk('presente', 11, 4)), chk(mk('presente', 15, 0, 1)), chk(mk('presente', 12, 3))];
        o.next = conjActive().join(); o.known = T(conjQueue(now)).includes('perfecto');
        // une vraie réponse fait passer l'étape ; l'annuler la défait
        localStorage.removeItem('conj_stage'); log(mk('presente', 11, 0)); conjSave({ [conjKey('ser', 'presente')]: rec() });
        openSRS('es'); srsState.forceKey = conjKey('ser', 'presente'); srsRefresh(); document.getElementById('conj-inp').value = srsState.conjPrompt.answer; conjCheck(); srsGrade(2); await wait();
        o.live = conjActive().join(); srsUndo(); await wait(); o.undone = conjActive().join();
        // fenêtre des étapes : « je le connais » et « à retravailler » (compteur remis à zéro)
        conjStageOpen(); const box = document.getElementById('crs-modal-box'); o.rows = box.querySelectorAll('.stg').length; box.querySelector('.stg.on button').click();
        o.manual = conjActive().join(); [...document.querySelectorAll('#crs-modal-box .stg button')].find(b => b.textContent === 'À retravailler').click(); o.redo = conjActive().join() + '|' + conjTenseStats().presente.n; crsCloseModal();
        o.label = document.getElementById('srs-conj-stage').textContent;
        CONJ_SEQ.forEach(t => conjSetKnown(t, true)); o.all = conjActive().length === 0 && conjQueue(now).news.length === 0; srsRefresh(); o.allLabel = document.getElementById('srs-conj-stage').textContent;
        o.saved = Object.keys(buildProgressExport().conj_stage.known).length === 9; o.seq = CONJ_SEQ.slice().sort().join() === CONJ_TENSES.slice().sort().join();
        localStorage.setItem('conj_stage', 'abîmé'); o.broken = conjActive().join() === o.start;
        return o;
      });
      const J = JSON.stringify(r);
      ok('deux temps ouverts au départ ; les autres attendent sans rien perdre', r.start === 'presente,preterito' && r.news === 'presente,preterito' && r.locked && r.seq, J);
      ok('temps acquis à 80 % sur 15 réponses du premier coup, puis le suivant s\'ouvre', JSON.stringify(r.rule) === JSON.stringify([null, null, null, 'presente']) && r.next === 'preterito,perfecto' && r.known, J);
      ok('l\'étape passe en répondant, et l\'annulation la défait', r.live === 'preterito,perfecto' && r.undone === 'presente,preterito', J);
      ok('réglage à la main, sauvegarde, tous les temps acquis', r.rows === 9 && r.manual === 'preterito,perfecto' && r.redo === 'presente,preterito|0' && /Présent 0\/0/.test(r.label) && r.all && /Tous/.test(r.allLabel) && r.saved && r.broken && p.errs.length === 0, J + p.errs.join(' | '));
      await p.close();
    }
    if(want('grammaire')) {
      console.log('\nGrammaire anglaise dans Réviser');
      const p = await open(browser, base);
      const r = await p.evaluate(async () => {
        const o = {}, now = Date.now(), wait = () => new Promise(r => setTimeout(r, 380)); o.bad = [];
        const ids = new Set(), texts = new Set();
        GRAMMAR_EN.forEach(R => { if(ids.has(R.id) || R.s.length !== 6 || !/^(B1|B2|C1)$/.test(R.lv) || !R.why || R.trap.length !== 2) o.bad.push(R.id); ids.add(R.id);
          R.s.forEach(s => { const P = { rule: R, text: s[0], answers: Array.isArray(s[1]) ? s[1] : [s[1]] };
            if(s[0].split('___').length !== 2 || texts.has(s[0]) || !s[2] || !s[3]) o.bad.push(s[0]); texts.add(s[0]);
            // chaque réponse prévue est juste, seule, avec le mot d'avant, en phrase entière, en majuscules, avec une apostrophe courbe ; l'indice brut ne l'est pas tout seul
            P.answers.forEach(a => { [a, a.toUpperCase(), a.replace(/'/g, '’'), gramFill({ ...P, answers: [a] }), ' ' + a + '. '].forEach(t => { if(gramJudge(t, P) !== 'ok') o.bad.push('refusé : ' + t); }); });
            ['', 'xyz', P.answers[0] + ' xyz'].forEach(t => { if(gramJudge(t, P) === 'ok') o.bad.push('accepté : ' + t + ' / ' + s[0]); }); }); });
        o.n = texts.size;
        const P = (t, a) => ({ text: t, answers: [].concat(a) });
        o.forms = [gramJudge("'ll stay", P('we ___ home', 'will stay')), gramJudge('will not have', P('I ___ it', "won't have")), gramJudge('I’ve been', P('I ___ there', 'have been')), gramJudge('dads', P("my ___ side", "dad's")), gramJudge('would stay', P('we ___ home', 'will stay')), gramJudge("'d seen", P('she ___ it', ['had seen', "'d seen"]))].join();
        // file : 4 nouvelles au plus, anglais seulement, urgentes d'abord, première carte dans les trois premières
        localStorage.setItem('gram_srs', '{}'); gramInvalidateCache(); localStorage.removeItem('gram_per_day'); srsRevlogSave([]);
        const q = gramQueue(now); o.first = q.news.map(e => e.key).join(); openSRS('en');
        o.pos = srsState.queue.findIndex(e => e.gram); o.es = srsBuildQueue('es').some(e => e.gram); o.order = new Set(gramOrder()).size;
        // fausse réponse : pas de « Bien », règle affichée ; bonne réponse : Bien possible, autre phrase la fois suivante
        const K = 'gram:past_ago|0', show = () => { srsState.forceKey = K; srsRefresh(); };
        srsRefresh(); show(); const t1 = srsState.gramPrompt.text; o.hides = !document.querySelector('.srs-card.top').textContent.includes('Prétérit');
        document.getElementById('conj-inp').value = 'have discovered'; srsReveal(); o.ko = srsState.revealed && document.querySelector('.srs-grade-good').disabled && document.getElementById('conj-result').textContent.includes('Jamais have');
        srsGrade(2); o.block = !gramLoad()[K]; srsGrade(0); await wait(); show(); o.same = srsState.gramPrompt.text === t1;
        document.getElementById('conj-inp').value = 'Discovered'; gramCheck(); o.ok = !document.querySelector('.srs-grade-good').disabled; srsGrade(2); await wait(); show(); o.other = srsState.gramPrompt.text !== t1;
        const n = srsRevlogLoad().filter(x => gramIsKey(x[0])).length; srsUndo(); await wait(); o.undo = n === 2 && srsRevlogLoad().filter(x => gramIsKey(x[0])).length === 1 && !gramLoad()[K].p;
        // une carte ouverte aujourd'hui compte dans les 4 ; réglage à 0 : plus rien ; sauvegarde ; bilan lisible
        o.quota = gramQueue(now).news.length; gramSetPerDay(-40); o.off = !srsState.queue.some(e => e.gram); gramSetPerDay(8);
        const b = buildProgressExport(); o.saved = !!b.gram_srs[K] && b.gram_per_day === 8; o.bilan = bilanData().worst.some(w => w.word.startsWith('Prétérit'));
        // règle retirée un jour : sa carte ne fait rien planter
        const st = gramLoad(); st['gram:disparue|0'] = { ...gramNewRec(), reps: 2, st: 'review', due: now - 1 }; gramSave(st); srsRefresh(); o.gone = !srsState.queue.some(e => e.key.includes('disparue'));
        return o;
      });
      const J = JSON.stringify(r);
      ok(`contenu : ${r.n} phrases bien formées, chaque réponse prévue est acceptée`, r.bad.length === 0 && r.n === 174 && r.order === 87, J);
      ok('correction : contractions et apostrophes acceptées, mauvais temps refusé', r.forms === 'ok,ok,ok,ko,ko,ok', J);
      ok('4 nouvelles par jour, en anglais seulement, dès le début de la séance', r.first === 'gram:past_ago|0,gram:cond1|0,gram:past_ago|1,gram:used_to|0' && r.pos >= 0 && r.pos <= 2 && !r.es, J);
      ok('faux : pas de « Bien », la règle s\'affiche ; juste : la phrase change ; annuler marche', r.hides && r.ko && r.block && r.same && r.ok && r.other && r.undo, J);
      ok('quota, réglage à 0, sauvegarde, bilan', r.quota === 3 && r.off && r.saved && r.bilan && r.gone && p.errs.length === 0, J + p.errs.join(' | '));
      await p.close();
    }
    if(want('types')) {
      console.log('\nRéviser : filtre par type et autre carte');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}, day = 864e5, now = Date.now(), d = srsLoad();
        const en = Object.keys(d).filter(k => k.startsWith('en:') && !srsTwinOf(k, 'en', k.slice(3))).slice(0, 60);
        en.forEach((k, i) => { if(i < 10) Object.assign(d[k], { reps: 5, st: 'review', interval: 10, s: 10, d: 5, lr: now - 10 * day, due: now - 1000, step: null });
          else if(i < 50) Object.assign(d[k], { reps: 6, st: 'review', interval: 30, s: 30, d: 5, lr: now - 5 * day, due: now + 25 * day, step: null }); });
        srsSave(d); localStorage.setItem('srs_new_per_day_en', '10'); localStorage.setItem('srs_smooth_cap', '0');
        openSRS('en');
        const before = JSON.stringify(srsState.counts), log0 = srsRevlogLoad().length, data0 = JSON.stringify(srsLoad());
        o.types = [...document.querySelectorAll('#srs-type-sel option')].map(b => b.textContent.trim());
        const all = srsState.queue.length;
        // autre carte : change de carte, ne note rien, garde le même nombre, revient en dernier
        const k1 = srsState.currentCard.key; srsSkip(); const k2 = srsState.currentCard.key; srsSkip();
        o.skip = k1 !== k2 && srsState.currentCard.key !== k1 && srsState.currentCard.key !== k2 && srsState.queue.length === all;
        o.last = srsState.queue.slice(-2).map(e => e.key).join() === [k1, k2].join() || !srsState.queue.some(e => e.key === k1);
        // après avoir vu la réponse aussi
        srsReveal(); srsSkip(); o.reveal = !srsState.revealed && document.getElementById('srs-grade-area').style.display === 'none';
        o.noTrace = srsRevlogLoad().length === log0 && JSON.stringify(srsLoad()) === data0;
        // filtres
        o.f = {};
        for(const t of ['new', 'rev', 'mine', 'prod', 'ecoute']) { srsSetType(t); const ok = srsTypeOk(t, 'en'); o.f[t] = [srsState.queue.length, srsState.queue.every(ok), document.getElementById('srs-type-sel').value === t ? 1 : 0]; }
        srsSetType('new'); o.counts = JSON.stringify(srsState.counts) === before;
        // le menu, les compteurs du haut et le total disent la même chose
        const same = () => { const opt = v => +document.querySelector(`#srs-type-sel option[value="${v}"]`).textContent.split('·').pop(), pill = id => +document.getElementById(id).textContent;
          return opt('new') === pill('srs-new-count') && opt('rev') === pill('srs-due-count') && opt('') === pill('srs-new-count') + pill('srs-due-count'); };
        o.same = [same()];
        srsSetType('gram'); o.gram = srsState.queue.length === 4 && srsState.queue.every(e => e.gram); gramSetPerDay(-40); srsSetType('new');
        // une nouvelle carte notée « Bien » passe dans « À revoir »
        const g = srsState.currentCard.key; srsReveal(); srsGrade(2); srsRefresh();
        srsSetType('rev'); o.stay = srsState.learnLater.concat(srsState.queue).some(e => e.key === g); o.same.push(same());
        srsSetType(''); o.same.push(same(), document.getElementById('srs-counter').textContent === `${srsState.typeCount.all} à réviser`);
        // seules des cartes en apprentissage à revoir (cas du 25/12) : « À revoir » les montre
        const sv = JSON.stringify(srsLoad()), d2 = srsLoad(); en.slice(0, 10).forEach(k => d2[k].due = now + 5 * day); srsSave(d2);
        ['prod', 'ecoute'].forEach(k => xcSetPerDay(k, -50)); srsState.currentCard = null; srsSetType('rev');
        o.learnOnly = srsState.queue.length === 1 && srsState.queue[0].key === g && same();
        srsSetType(''); o.off = srsState.typeFilter === null && srsState.queue.length > 5;
        // type épuisé : message et retour à tout
        srsSetType('ecoute');
        o.empty = document.getElementById('srs-empty').style.display === 'block' && document.getElementById('srs-empty-title').textContent;
        document.getElementById('srs-empty-add').click(); o.back = srsState.typeFilter === null && document.getElementById('srs-active').style.display === 'block';
        srsSetType('prod'); openSRS('es'); o.reset = srsState.typeFilter === null; o.esConj = [...document.querySelectorAll('#srs-type-sel option')].some(b => b.textContent.includes('Conjugaison'));
        srsSetType('conj'); o.conj = srsState.queue.length > 0 && srsState.queue.every(e => e.conj);
        return o;
      });
      ok('« Autre carte » change de carte sans rien noter', r.skip && r.last && r.reveal && r.noTrace, JSON.stringify(r));
      ok('chaque filtre ne montre que son type, les compteurs ne bougent pas', Object.values(r.f).every(x => x[1] && x[2] === 1) && r.f.new[0] > 0 && r.f.rev[0] >= 10 && r.same.every(Boolean) && r.learnOnly && r.f.prod[0] > 0 && r.counts && r.gram && r.stay && r.off && r.conj && r.esConj, JSON.stringify(r));
      ok('type épuisé : message puis retour à toutes les cartes', /Écoute/.test(r.empty) && r.back && r.reset && p.errs.length === 0, JSON.stringify(r) + p.errs.join(' | '));
      await p.close();
    }
    if(want('srs')) {
      console.log('\nRévision espacée (FSRS)');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const now = Date.UTC(2026, 0, 10, 12), fresh = { lang: 'en', reps: 0, interval: 0, due: 0, st: 'new' }, frozen = JSON.stringify(fresh);
        const g = [0, 1, 2, 3].map(x => srsNextState(fresh, x, 'k', now));
        // carte arrivée en révision : on enchaîne « Bien » jusqu'à l'état review
        let c = fresh, t = now, n = 0;
        while(n < 10 && (c = srsNextState(c, 2, 'k', t)).st !== 'review') { t = c.due; n++; }
        const rev = c, t2 = rev.due;
        const R = [0, 1, 2, 3].map(x => srsNextState(rev, x, 'k', t2));
        const again = srsNextState(rev, 2, 'k', t2), again2 = srsNextState(rev, 2, 'k', t2);
        return { pure: JSON.stringify(fresh) === frozen, reps: g.map(x => x.reps), dues: g.map(x => x.due - now), easyDue: g[3].due, goodDue: g[2].due,
                 graduated: rev.st === 'review' && rev.interval >= 1, steps: n,
                 ivl: R.map(x => x.st === 'review' ? x.interval : 0), lapse: R[0].lapses > (rev.lapses || 0), lapseSt: R[0].st,
                 determ: JSON.stringify(again) === JSON.stringify(again2), dueFuture: R.slice(1).every(x => x.due > t2),
                 isDue: srsIsDue({ ...rev, due: Date.now() - 1000 }), notDue: !srsIsDue({ ...rev, due: Date.now() + 864e5 * 3 }) };
      });
      ok('srsNextState ne modifie pas la carte d\'origine', r.pure);
      ok('chaque note compte une révision', r.reps.every(x => x === 1), r.reps);
      ok('nouvelle carte : Facile repousse plus loin que Bien, et Bien plus loin qu\'Encore', r.dues[3] > r.dues[2] && r.dues[2] > r.dues[0], r.dues);
      ok('une carte notée « Bien » finit par passer en révision (intervalle ≥ 1 jour)', r.graduated, 'étapes : ' + r.steps);
      ok('en révision : Difficile ≤ Bien ≤ Facile', r.ivl[1] <= r.ivl[2] && r.ivl[2] <= r.ivl[3] && r.ivl[1] >= 1, r.ivl);
      ok('« Encore » sur une carte acquise compte un oubli et la remet en réapprentissage', r.lapse && r.lapseSt === 'relearning', r.lapseSt);
      ok('même carte + même note = même résultat (déterministe)', r.determ);
      ok('la prochaine échéance est toujours dans le futur', r.dueFuture);
      ok('srsIsDue : carte échue oui, carte future non', r.isDue && r.notDue);
      await p.close();
    }

    if(want('donnees')) {
      console.log('\nFormat des données');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const bad = [];
        for(const l of ['es', 'en', 'ln']) {
          const C = COURSES[l]; if(!C || !C.sections.length || !C.units.length) { bad.push(l + ' : cours vide'); continue; }
          C.units.forEach((u, i) => {
            if(!u.t || !u.e || !(u.s >= 0 && u.s < C.sections.length)) bad.push(`${l} unité ${i} : titre, emoji ou section`);
            if(!Array.isArray(u.w) || !u.w.length) bad.push(`${l} « ${u.t} » : pas de mots`);
            (u.w || []).forEach(w => { if(!w[0] || !w[1]) bad.push(`${l} « ${u.t} » : mot sans traduction (${w[0]})`); });
            if(u.g) (u.g.q || []).forEach(q => { if(!(q[2] >= 0 && q[2] < q[1].length)) bad.push(`${l} « ${u.t} » : question de grammaire sans bonne réponse`); });
          });
          const seen = new Set(); getDeckForLang(l).forEach(c => { if(!c || !c[l] || !c.fr) bad.push(l + ' paquet : carte incomplète'); });
        }
        JOURNAL_SESSIONS.forEach(s => { if(!s.date) bad.push('journal : session sans date'); });
        for(const l in STORIES) STORIES[l].forEach((s, i) => { if(!s || !s.id || !s.steps || !s.steps.length) bad.push(`histoire ${l} n°${i} invalide`); });
        const ids = Object.values(STORIES).flat().filter(Boolean).map(s => s.id);
        if(new Set(ids).size !== ids.length) bad.push('histoires : identifiant en double');
        return bad;
      });
      ok('cours, paquets, journal et histoires bien formés', r.length === 0, r.slice(0, 8).join(' ; '));
      await p.close();
    }

    if(want('fiches')) {
      console.log('\nFiches de mots');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const out = {};
        for(const l of ['es', 'en', 'ln']) {
          const words = new Set();
          COURSES[l].units.forEach(u => u.w.forEach(w => words.add(w[0])));
          getDeckForLang(l).forEach(c => c && words.add(c[l]));
          JOURNAL_SESSIONS.forEach(s => ((l === 'es' ? (s.es || s.mots) : s[l]) || []).forEach(w => words.add(w[0])));
          out[l] = { n: words.size, missing: [...words].filter(w => !ficheHas(l, w)) };
        }
        return out;
      });
      for(const l of ['es', 'en', 'ln']) ok(`${l} : les ${r[l].n} mots ont une fiche`, r[l].missing.length === 0, 'sans fiche : ' + r[l].missing.slice(0, 12).join(', '));
      const noTip = await p.evaluate(() => { const o = []; for(const l in CRS_FB) for(const w in CRS_FB[l]) if(!CRS_FB[l][w].tip) o.push(l + ':' + w); return o; });
      ok('chaque fiche a son astuce « Pour retenir »', noTip.length === 0, noTip.slice(0, 12).join(', '));
      const shown = () => p.evaluate(() => document.getElementById('crs-modal').classList.contains('show') && document.getElementById('crs-modal-box').textContent.length > 20);
      await p.evaluate(() => { currentLang = 'en'; selectLang('en'); showScreen('screen-journal'); renderJournal('en'); const c = document.querySelector('#journal-content .journal-word-chip.has-fiche'); if(c) c.click(); });
      ok('un mot du journal ouvre sa fiche', await shown());
      await p.evaluate(() => { crsCloseModal(); openSRS('en'); showDirectory(); const r = document.querySelector('#dir-content .dir-row.has-fiche'); if(r) r.click(); });
      ok("un mot de l'annuaire ouvre sa fiche, au-dessus de l'annuaire", await shown() && await p.evaluate(() => { const b = document.getElementById('crs-modal-box').getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + 30).closest('#crs-modal') !== null; }));
      await p.close();
    }

    if(want('audio')) {
      console.log('\nVoix');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const out = { ids: {}, missing: {} };
        for(const l of ['en', 'es']) {
          out.ids[l] = Object.values(AUDIO_MAP[l]);
          const texts = new Set(); const add = t => { t = String(t || '').replace(/\(.*?\)/g, '').trim(); if(t) texts.add(t); };
          COURSES[l].units.forEach(u => u.w.forEach(w => { add(w[0]); add(w[2]); }));
          out.missing[l] = [...texts].filter(t => !AUDIO_MAP[l][t]);
        }
        return out;
      });
      for(const l of ['en', 'es']) {
        const lost = r.ids[l].filter(id => !fs.existsSync(path.join(ROOT, 'audio', l, id + '.mp3')));
        ok(`${l} : chaque entrée de l'index pointe vers un fichier MP3 (${r.ids[l].length})`, lost.length === 0, lost.slice(0, 5).join(', '));
        if(r.missing[l].length) warn(`${l} : ${r.missing[l].length} texte(s) des cours sans voix (à générer) : ${r.missing[l].slice(0, 4).join(' · ')}`);
      }
      await p.close();
    }

    if(want('progression')) {
      console.log('\nProgression conservée');
      const p = await open(browser, base);
      const before = await p.evaluate(async () => {
        localStorage.setItem('gram_per_day', '0');   // les cartes à taper ont leurs propres tests
        openSRS('en'); const done = [];
        for(let i = 0; i < 6 && srsState.currentCard; i++) { const c = srsState.currentCard; done.push(c.lang + ':' + c.word); srsReveal(); srsGrade(i === 0 ? 0 : 2); await new Promise(r => setTimeout(r, 450)); }
        const d = JSON.parse(localStorage.getItem('srs_data'));
        return { done, studied: Object.values(d).filter(c => c.reps > 0).length, revlog: srsRevlogLoad().length, total: Object.keys(d).length };
      });
      ok('noter des cartes les enregistre', before.studied >= 2 && before.revlog >= 6, JSON.stringify(before));
      for(let k = 0; k < 2; k++) { await p.reload(); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(500); }
      const after = await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('srs_data')); return { studied: Object.values(d).filter(c => c.reps > 0).length, revlog: srsRevlogLoad().length, total: Object.keys(d).length }; });
      ok('après deux rechargements : mêmes cartes étudiées, même historique, aucune carte recréée', after.studied === before.studied && after.revlog === before.revlog && after.total === before.total, JSON.stringify({ before, after }));
      ok('aucune erreur JavaScript', p.errs.length === 0, p.errs.join(' | '));
      await p.close();
    }

    if(want('ecrans')) {
      for(const theme of ['light', 'dark']) {
        console.log(`\nÉcrans (${theme === 'light' ? 'clair' : 'sombre'})`);
        const p = await open(browser, base, { fn: t => localStorage.setItem('aprende_theme', t), arg: theme });
        const broken = [], faint = [];
        for(const [name, code] of SCREENS) {
          const n = p.errs.length;
          try { await p.evaluate(code); } catch(e) { broken.push(name + ' : ' + e.message.split('\n')[0]); }
          await p.waitForTimeout(120);
          if(p.errs.length > n) broken.push(name + ' : ' + p.errs.slice(n).join(' | '));
          { await p.waitForTimeout(200); for(const m of await p.evaluate(AUDIT, 2.1)) faint.push(name + ' : ' + m); }
        }
        ok(`${SCREENS.length} écrans s'ouvrent sans erreur`, broken.length === 0, broken.slice(0, 6).join('\n      '));
        if(args.includes('--contraste')) console.log(faint.join('\n'));
        else ok('tous les textes sont lisibles sur leur fond', faint.length === 0, faint.slice(0, 8).join('\n      '));
        ok('le thème demandé est appliqué', await p.evaluate(t => document.body.classList.contains('dark') === (t === 'dark'), theme));
        await p.close();
      }
    }

    if(want('lecons')) {
      console.log('\nLeçons');
      for(const l of ['es', 'en', 'ln']) {
        const p = await open(browser, base);
        const res = await p.evaluate(async (l) => {
          try { crsCloseModal(); } catch(e) {}
          const u = COURSES[l].units.findIndex(x => x.free) >= 0 ? COURSES[l].units.findIndex(x => x.free) : 0;
          currentLang = l; crsStart(l, u, 0);
          const wait = ms => new Promise(r => setTimeout(r, ms)), scr = () => document.querySelector('.screen.active').id;
          let i = 0, wrongDone = false, wrongConj = false, sawConj = false;
          for(; i < 400 && crs && !crs.finished; i++) {
            const ex = crs.q[crs.i];
            if(!crs.checked && ['tf', 'ft', 'listen', 'fill', 'gq', 'readctx'].includes(ex.t)) {
              let k = ex.opts.indexOf(ex.ans);
              if(!wrongDone && ex.opts.length > 1) { k = (k + 1) % ex.opts.length; wrongDone = true; }   // une erreur volontaire, pour tester ce chemin
              crsPick(k);
            } else if(!crs.checked && ex.t === 'dictee') { const el = document.getElementById('ls-dict-inp'); el.value = ex.w[0]; el.dispatchEvent(new Event('input', { bubbles: true })); }
            else if(!crs.checked && ex.t === 'conj') { sawConj = true; const c = CONJ_SENT[ex.c], el = document.getElementById('ls-conj-inp'); el.value = wrongConj ? conjAnswer(c) : 'zzz'; wrongConj = true; }
            else if(!crs.checked && ex.t === 'freetr') { const el = document.getElementById('ls-freetr-inp'); el.value = ex.w[0]; el.dispatchEvent(new Event('input', { bubbles: true })); }
            else if(!crs.checked && ex.t === 'build') {
              const used = new Set();
              crsTok(ex.w[2]).forEach(tok => { const j = ex.tiles.findIndex((t, j) => !used.has(j) && crsTokN(t) === crsTokN(tok)); if(j >= 0) { used.add(j); crsTile(j); } });
            } else if(!crs.checked && ex.t === 'match') {
              ex.ws.forEach((w, wi) => { crsMatch('l', wi); crsMatch('r', wi); });
              await wait(500);
            }
            crsAction(); await wait(40);
          }
          return { steps: i, finished: !!(crs && crs.finished), sawConj, screen: scr(), done: (JSON.parse(localStorage.getItem('crs_prog') || '{}')[l] || {})[u] || 0 };
        }, l);
        ok(`${l} : une leçon se joue jusqu'au bout sans erreur`, p.errs.length === 0 && res.finished, JSON.stringify(res) + ' ' + p.errs.join(' | '));
        if(l === 'es') ok('es : la leçon contient de la conjugaison en contexte', res.sawConj === true);
        await p.close();
      }
    }

    if(want('histoires')) {
      console.log('\nHistoires');
      const p = await open(browser, base);
      const list = await p.evaluate(() => Object.entries(STORIES).flatMap(([l, a]) => a.map(s => [l, s.id])));
      const broken = [];
      for(const [l, id] of list) {
        const n = p.errs.length;
        const steps = await p.evaluate(async ([l, id]) => {
          const wait = ms => new Promise(r => setTimeout(r, ms)); try { crsCloseModal(); } catch(e) {} currentLang = l; storyPlay(l, id); await wait(200); const total = () => story.steps.length;
          let i = 0;
          for(; i < 300 && story && story.step < total(); i++) {
            const st = story.steps[story.step], box = document.getElementById('sq-' + story.step), answered = box && box.dataset.answered;
            if(st.type === 'q' && !answered) storyAnswer(story.step, st.ans);
            else if(st.type === 'choice' && !answered) storyChoose(story.step, (i % 2) ? Math.max(0, st.opts.findIndex(o => o.best)) : st.opts.length - 1);
            else storyNext();
            await wait(25);
          }
          return (story && story.step < total()) ? -i : i;
        }, [l, id]);
        if(p.errs.length > n || steps < 3) broken.push(`${l}:${id} (${steps} actions) ${p.errs.slice(n).join(' | ')}`);
      }
      ok(`${list.length} histoires se jouent jusqu'au bout`, broken.length === 0, broken.join('\n      '));
      await p.close();
    }

    if(want('mots')) {
      console.log('\nMots en attente traités autrement au génère');
      const p = await open(browser, base, { fn: () => localStorage.setItem('pending_words', JSON.stringify([
        { w: 'eatch', l: 'en', t: 1 }, { w: 'step asside', l: 'en', t: 2 }, { w: 'with my friends', l: 'en', t: 3 }, { w: 'zzz pas encore traité', l: 'en', t: 4 }])) });
      const r = await p.evaluate(() => { const n = pwClean(); return { n, left: pwLoad().map(x => x.w) }; });
      ok('un mot intégré sous une autre forme (=>) ou laissé de côté (!) quitte la liste', r.n === 3 && JSON.stringify(r.left) === '["zzz pas encore traité"]', JSON.stringify(r));
      await p.close();
    }

    if(want('rapport')) {
      console.log('\nVersions idiomatiques des rapports');
      const p = await open(browser, base);
      const r = await p.evaluate(() => { const key = Object.keys(ORAL_IDIOMATIC)[0], [d, theme] = key.split('|');
        localStorage.setItem('oral_reports', JSON.stringify([{ d, theme, lang: 'en', t: 1, n: { errors: 1, better: 0 } }]));
        openOralTexts(); const t = document.querySelector('.ot-text.idio'); const tab = document.querySelectorAll('.ot-tab')[1]; if(tab) tab.click(); const st = document.querySelector('.ot-text.stress');
        return { ok: !!t, bold: t ? t.querySelectorAll('b').length : 0, stress: !!st && !st.hidden && t.hidden && /[A-Z]{2,}/.test(st.textContent) && /\u2011/.test(st.textContent) }; });
      ok('le rapport affiche sa version idiomatique (expressions en gras) et sa version « Rythme » (accents, tirets insécables)', r.ok && r.bold > 3 && r.stress, JSON.stringify(r));
      await p.close();
    }

    if(want('rattrapage')) {
      console.log('\nMode rattrapage et cartes acquises');
      const p = await open(browser, base, { fn: () => {
        const now = Date.now(), d = 864e5, data = {};
        for(let i = 0; i < 100; i++) data['es:mot' + i] = { lang: 'es', reps: 3, interval: 4, due: now - (2 + i % 9) * d, lr: now - (8 + i % 9) * d, s: 4 + (i % 7), d: 5, st: 'review' };
        for(let i = 0; i < 30; i++) data['es:nuevo' + i] = { lang: 'es', reps: 0, interval: 0, due: now };
        for(let i = 0; i < 3; i++) data['es:acquis' + i] = { lang: 'es', reps: 6, interval: 40, due: now + 40 * d, lr: now - d, s: 40, d: 4, st: 'review' };
        localStorage.setItem('srs_data', JSON.stringify(data)); localStorage.setItem('conj_per_day', '0');
        localStorage.setItem('xc_prod_per_day_es', '0'); localStorage.setItem('xc_ecoute_per_day_es', '0'); } });
      const r = await p.evaluate(() => {
        const q = srsBuildQueue('es'), c = srsState.counts;
        const words = q.filter(e => e.key && e.key.startsWith('es:') && e.reps > 0 && !srsIsIntraday(e));
        const rs = words.map(e => srsRecallNow(e, Date.now())); const sorted = rs.every((v, i) => !i || rs[i - 1] <= v + 1e-9);
        localStorage.setItem('srs_catchup_es', 'off'); const q2 = srsBuildQueue('es'), c2 = srsState.counts;
        localStorage.setItem('srs_catchup_es', '1');
        showDirectory('mastered'); const m = window._dirItems.length; closeDirectory();
        return { overdue: c.overdue, catchup: c.catchup, words: words.length, deferred: c.deferred, newC: c.newC, sorted, offCatchup: c2.catchup, offNew: c2.newC, offWords: q2.filter(e => e.key && e.key.startsWith('es:') && e.reps > 0 && !srsIsIntraday(e)).length, mastered: m, chip: c.mastered };
      });
      ok('plus de 60 cartes en retard : rattrapage, 40 révisions max, les plus oubliées d\'abord, nouvelles en pause', r.catchup && r.words === 40 && r.deferred > 0 && r.newC === 0 && r.sorted, JSON.stringify(r));
      ok('rattrapage désactivé : toutes les révisions et les nouvelles reviennent', !r.offCatchup && r.offWords >= 100 && r.offNew > 0, JSON.stringify(r));
      ok('« Acquis » ouvre l\'annuaire sur les cartes acquises', r.mastered >= 3 && r.mastered === r.chip, JSON.stringify(r));
      await p.close();
    }

    if(want('rappel')) {
      console.log('\nRappel des révisions à l\'ouverture');
      const p = await open(browser, base, { fn: () => {
        const now = Date.now(), d = 864e5, data = {};
        for(let i = 0; i < 12; i++) data['es:rr' + i] = { lang: 'es', reps: 3, interval: 4, due: now - 3 * d, lr: now - 7 * d, s: 4, d: 5, st: 'review' };
        localStorage.setItem('srs_data', JSON.stringify(data));
        localStorage.setItem('srs_revlog', JSON.stringify([['es:rr0', now - 3 * d, 2, 2, 4, 3000]]));
        localStorage.setItem('srs_new_per_day_en', '0'); localStorage.setItem('srs_new_per_day_es', '0'); } });
      const r = await p.evaluate(() => {
        const m = rrMessages(), es = m.find(x => x.lang === 'es');
        const shown = rrShow(true), html = document.getElementById('crs-modal-box').innerHTML; crsCloseModal();
        localStorage.setItem('rr_snooze', rrToday()); const snoozed = rrShow();
        return { n: m.length, es: !!es, urgent: es && es.urgent, days: /3 jours/.test(es ? es.txt : ''), en: !!m.find(x => x.lang === 'en'), shown, btn: /openSRS\('es'\)/.test(html), snoozed };
      });
      ok('à l\'ouverture : rappel de l\'espagnol non révisé depuis 3 jours, bouton pour réviser, « Plus aujourd\'hui » respecté', r.es && r.urgent && r.days && !r.en && r.shown && r.btn && !r.snoozed, JSON.stringify(r));
      await p.close();
    }

    if(want('perso')) {
      console.log('\nTes mots Perso d\'abord, cartes en plus niveau 2, mots confondus, suivi de l\'oral');
      const p = await open(browser, base, { fn: () => {
        localStorage.setItem('srs_new_per_day_en', '9'); localStorage.setItem('srs_catchup_en', 'off');
        localStorage.setItem('oral_reports', JSON.stringify([{ d: '2026-11-01', t: 1, lang: 'en', theme: 'A', level: 'B1' }, { d: '2026-11-10', t: 2, lang: 'en', theme: 'B', level: 'B2' }]));
      } });
      const r = await p.evaluate(() => {
        const q = srsBuildQueue('en'), c = srsState.counts;
        const perso = q.filter(e => !e.reps && srsIsPerso('en', e.key)).length, news = q.filter(e => !e.reps && e.key && e.key.startsWith('en:')).length;
        // niveau 2 : une carte réussie 3 fois passe à la phrase
        const w = COURSES.en.units.find(u => u.t === 'Undercover : bluffs & betrayals').w.find(x => x[0] === 'to blend in');
        const d = srsGetCardData('en', w[0]);
        const m1 = xcMode('prod', 'en', w[0], { reps: 1, interval: 2 }, d).mode, m2 = xcMode('prod', 'en', w[0], { reps: 3, interval: 9 }, d).mode;
        const e2 = xcMode('ecoute', 'en', w[0], { reps: 4, interval: 12 }, d);
        const cfq = cfBuild('en'); const ok3 = cfq.every(x => x.opts.length >= 3 && x.opts.filter(o => o.ok).length === 1 && x.hit);
        const html = orLevelHTML('en'); const rr = rrMessages().some(m => m.lang === 'oral');
        return { perso, news, persoPicked: c.persoPicked, m1, m2, e2: e2.mode, cf: cfq.length, ok3, chart: (html.match(/orl-dot/g) || []).length, rr };
      });
      ok('nouvelles cartes : tes mots Perso d\'abord (deux tiers)', r.persoPicked === 6 && r.perso === 6 && r.news === 9, JSON.stringify(r));
      ok('carte en plus réussie 3 fois : niveau 2 (phrase à traduire)', r.m1 === 'word' && r.m2 === 'trans' && ['trans', 'dict2'].includes(r.e2), JSON.stringify(r));
      ok('atelier mots confondus : phrases à trous, un seul bon mot parmi ses voisins', r.cf >= 3 && r.ok3, JSON.stringify(r));
      ok('suivi de l\'oral : courbe des niveaux et rappel après 7 jours sans vocal', r.chart === 2 && r.rr, JSON.stringify(r));
      await p.close();
    }

    if(want('mixte')) {
      console.log('\nSéance mixte et lissage de la charge');
      const p = await open(browser, base, { fn: () => {
        const now = Date.now(), d = 864e5, data = {};
        for(let i = 0; i < 30; i++) data['es:mx' + i] = { lang: 'es', reps: 3, interval: 4, due: now - d, lr: now - 5 * d, s: 4, d: 5, st: 'review' };
        for(let i = 0; i < 60; i++) data['en:mx' + i] = { lang: 'en', reps: 3, interval: 4, due: now - d, lr: now - 5 * d, s: 4, d: 5, st: 'review' };
        for(let i = 0; i < 120; i++) data['en:pic' + i] = { lang: 'en', reps: 2, interval: 3, due: now + 2.2 * d, lr: now - d, s: 3, d: 5, st: 'review' };
        localStorage.setItem('srs_data', JSON.stringify(data)); localStorage.setItem('srs_catchup_en', 'off'); localStorage.setItem('srs_catchup_es', 'off');
        localStorage.setItem('srs_new_per_day_en', '10'); localStorage.setItem('srs_smooth_cap', '100'); } });
      const r = await p.evaluate(async () => {
        const fc = srsForecast('en'), sm = srsSmooth('en'); srsBuildQueue('en'); const c = srsState.counts;
        localStorage.setItem('srs_smooth_cap', '0'); srsBuildQueue('en'); const c0 = srsState.counts; localStorage.setItem('srs_smooth_cap', '100');
        const plan = mixPlan(15); mixStart(15); const l1 = srsState.lang;
        srsGrade && srsState.currentCard && srsGrade(2); await new Promise(r => setTimeout(r, 500));
        srsState.mix.langStart -= srsState.mix.plan[0].ms + 1; srsRefresh(); await new Promise(r => setTimeout(r, 600));
        const l2 = srsState.lang, cnt = { ...srsState.mix.counts };
        srsState.mix.start -= 16 * 60000; srsRefresh();
        return { peak: sm.peak, factor: sm.factor, smooth: !!c.smooth, newC: c.newC, newOff: c0.newC, plan: plan.map(x => x.lang), l1, l2, cnt, ended: !srsState.mix, modal: document.getElementById('crs-modal').classList.contains('show') };
      });
      ok('lissage : 120 cartes prévues un jour au-delà du max → pas de nouvelles ; sans lissage, elles reviennent', r.peak >= 120 && r.factor === 0 && r.smooth && r.newC === 0 && r.newOff > 0, JSON.stringify(r));
      ok('séance mixte : espagnol puis anglais, bilan à la fin', r.plan.join() === 'es,en' && r.l1 === 'es' && r.l2 === 'en' && r.ended && r.modal, JSON.stringify(r));
      await p.close();
    }

    if(want('pieges')) {
      console.log('\nPièges des QCM');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const close = crsTooClose(['plant', 'usine, centrale (grand site) · C1 facility · C2 works'], ['factory', 'usine · C1 plant, facility · C2 works']);
        const far = crsTooClose(['plant', 'usine, centrale (grand site) · C1 facility'], ['deter', 'dissuader · C1 discourage']);
        const w = ['plant', 'usine, centrale (grand site) · C1 facility · C2 works'];
        let bad = 0; for(let i = 0; i < 40; i++) crsDistract('en', w, 1, 3).forEach(v => { if(crsSenses(v).has('usine') || /\bplant\b/i.test(v)) bad++; });
        return { close, far, bad };
      });
      ok('deux fiches « usine » ne servent pas de piège l\'une pour l\'autre', r.close && !r.far && r.bad === 0, JSON.stringify(r));
      await p.close();
    }

    if(want('niveau')) {
      console.log('\nTest de niveau');
      const p = await open(browser, base);
      const r = await p.evaluate(() => {
        const o = {}; localStorage.removeItem('level_tests');
        o.data = LT_VOCAB.every(x => x[3].length === 3 && !x[3].includes(x[2])) && LT_GRAMMAR.every(x => x[1].includes('___') && x[3].length === 3 && !x[3].includes(x[2]));
        o.link = c1DashHTML().includes('ltOpen()');
        ltOpen(); ltStart();
        o.n = lt.q.length; o.order = lt.q.filter(q => q.part === 'v').map(q => q.lvl).join('') === 'B1'.repeat(8) + 'B2'.repeat(8) + 'C1'.repeat(8) + 'C2'.repeat(8);
        o.opts = document.querySelectorAll('.lt-opt').length;
        // bonnes réponses jusqu'au C1, « je ne sais pas » au C2
        while(lt) { const Q = lt.q[lt.i]; ltAnswer(Q.lvl === 'C2' ? -1 : Q.opts.indexOf(Q.ans)); }
        const T = ltLoad()[0];
        o.levels = [T.vLevel, T.gLevel, T.wrong.length];
        o.gap = ltLevel([{ part: 'v', lvl: 'B1', ok: false }, { part: 'v', lvl: 'B2', ok: true }], 'v').level;
        o.prompt = ltOralPrompt().includes('=== RAPPORT APRENDE ===') && ltOralPrompt().includes('Task 3') && !ltOralPrompt().includes('{');
        o.exported = buildProgressExport().level_tests.length === 1; { const c = () => ltButtonsHTML().replace(/<[^>]+>/g, '|').replace(/\|+/g, '|'), keep = orLoad(); o.oral = c(); orSave([{ d: '2026-12-28', t: 1, lang: 'en', theme: 'Test de niveau oral', strengths: [] }]); o.done = c(); orSave(keep); ltOpen(); o.only = /Passer seulement l'oral/.test(document.getElementById('crs-modal-box').textContent); crsCloseModal(); }
        o.summary = ltSummaryHTML().includes('C1');
        return o;
      });
      ok('le test est relié au plan C1, 56 questions du B1 au C2', r.data && r.link && r.n === 56 && r.order && r.opts === 5, JSON.stringify(r));
      ok('le niveau est le plus haut validé à 75 %, sans trou', JSON.stringify(r.levels) === JSON.stringify(['C1', 'C1', 14]) && r.gap === 'B1 non atteint', JSON.stringify(r));
      ok('le test oral reste accessible après l\'écrit, jusqu\'à son rapport', r.oral === '|🎙️ Test oral de niveau|📝 Test écrit|' && r.done === '|📝 Test de niveau|' && r.only, JSON.stringify([r.oral, r.done, r.only]));
      ok('consigne orale au format du rapport ; résultat sauvegardé', r.prompt && r.exported && r.summary && p.errs.length === 0, p.errs.join(' | '));
      await p.close();
    }

    if(want('sauvegarde') && process.env.APRENDE_BACKUP) {
      console.log('\nSauvegarde réelle');
      const bk = JSON.parse(fs.readFileSync(process.env.APRENDE_BACKUP, 'utf8')), src = bk.data || bk;
      const parse = v => typeof v === 'string' ? JSON.parse(v) : v;
      const exp = { studied: Object.values(parse(src.srs_data)).filter(c => c.reps > 0).length, revlog: parse(src.srs_revlog).length };
      const p = await open(browser, base, { fn: d => { for(const k in d) { if(['version', 'exported_at', 'app'].includes(k)) continue; localStorage.setItem(k, typeof d[k] === 'string' ? d[k] : JSON.stringify(d[k])); } }, arg: src });
      await p.reload(); await p.waitForFunction(() => typeof srsState !== 'undefined' && document.querySelector('.screen.active')); await p.waitForTimeout(500);
      const got = await p.evaluate(() => ({ studied: Object.values(JSON.parse(localStorage.getItem('srs_data'))).filter(c => c.reps > 0).length, revlog: srsRevlogLoad().length }));
      ok(`les ${exp.studied} cartes étudiées et les ${exp.revlog} révisions sont conservées`, got.studied >= exp.studied && got.revlog === exp.revlog, JSON.stringify({ exp, got }));
      const same = await p.evaluate(L => JSON.stringify(srsRevlogLoad()) === JSON.stringify(L) && localStorage.getItem('srs_revlog') === null, parse(src.srs_revlog));
      ok('vrai historique converti au format compact, à l\'identique', same);
      const q = await p.evaluate(() => { localStorage.setItem('srs_catchup_en', 'off'); localStorage.setItem('srs_new_per_day_en', '20'); localStorage.setItem('srs_smooth_cap', '0'); srsState.lang = 'en'; srsBuildQueue('en'); const c = srsState.counts; return { newC: c.newC, buried: c.buried, catchup: c.catchup, smooth: c.smooth, left: c.newLeft, npd: srsNewPerDay('en'), intro: srsIntroducedToday('en'), unseen: Object.values(JSON.parse(localStorage.getItem('srs_data'))).filter(x => x.lang === 'en' && !x.reps).length, fams: [srsFamilyKey('my results'), srsFamilyKey('my time off'), srsFamilyKey('maleta'), srsFamilyKey('maletero')] }; });
      const tw = await p.evaluate(() => {
        const d = srsLoad(), M = 'en:to get hold of sb', T = 'en:get hold of sb', past = Date.now() - 864e5;
        d[M] = { ...(d[M] || {}), lang: 'en', word: 'to get hold of sb', reps: 12, interval: 17, st: 'review', s: 15, d: 6, lr: past - 17 * 864e5, due: past, step: null };
        d[T] = { lang: 'en', word: 'get hold of sb', reps: 0, interval: 0, st: 'new', due: past };
        srsState.lang = 'en'; srsState.currentCard = null; localStorage.setItem('srs_new_per_day_en', '400');
        const q = srsBuildQueue('en').map(e => e.key), hid = Object.keys(d).filter(k => { const t = srsTwinOf(k, d[k].lang, k.split(':').slice(1).join(':')); return t && d[t]; });
        return { main: q.includes(M), twin: q.includes(T), kept: !!d[T], hid };
      });
      ok('carte jumelle : seule la carte principale est proposée, rien n\'est supprimé', tw.main && !tw.twin && tw.kept && tw.hid.filter(k => !k.includes(' / ')).length < 20 && tw.hid.length < 60, JSON.stringify(tw));
      ok('les expressions ne bloquent plus les nouvelles cartes (familles = mots seuls)', q.newC >= Math.min(15, q.npd - q.intro) && q.fams[0] !== q.fams[1] && q.fams[2] === q.fams[3], JSON.stringify(q));
      ok('aucune erreur JavaScript', p.errs.length === 0, p.errs.join(' | '));
      await p.close();
    }
  } finally { await browser.close(); srv.close(); }
  if(!args.includes('--globals')) {
    console.log(`\n${passed} réussi(s), ${failed} échoué(s)` + (warnings.length ? `, ${warnings.length} avertissement(s)` : ''));
    process.exit(failed ? 1 : 0);
  }
})().catch(e => { console.error(e); process.exit(1); });
