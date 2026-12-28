// ─────────────────────────────────────────────────────────────
// Test de niveau d'anglais : vocabulaire (B1 → C2), grammaire (B1 → C2),
// puis expression orale via Gemini (rapport importé comme les autres).
// Résultats dans localStorage « level_tests » (sauvegardés avec la progression).
// ─────────────────────────────────────────────────────────────
const LT_LEVELS = ['B1', 'B2', 'C1', 'C2'];
// [niveau, mot, bonne réponse, 3 leurres]
const LT_VOCAB = [
  ['B1', 'reliable', 'fiable', ['agréable', 'relié', 'disponible']],
  ['B1', 'to borrow', 'emprunter', ['prêter', 'creuser', 'rendre']],
  ['B1', 'annoyed', 'agacé', ['ennuyé, qui s\'ennuie', 'annoncé', 'inquiet']],
  ['B1', 'recently', 'récemment', ['bientôt', 'rarement', 'actuellement']],
  ['B1', 'to afford', 'avoir les moyens de', ['offrir en cadeau', 'affronter', 'se permettre de dire']],
  ['B1', 'to behave', 'se comporter', ['se cacher', 'appartenir', 'croire']],
  ['B1', 'a fee', 'des frais, un tarif', ['une fée', 'une amende', 'un salaire']],
  ['B1', 'to improve', 'améliorer', ['improviser', 'prouver', 'imposer']],
  ['B2', 'reluctant', 'réticent', ['reconnaissant', 'brillant', 'rassuré']],
  ['B2', 'thorough', 'minutieux, approfondi', ['à travers', 'rugueux', 'pressé']],
  ['B2', 'scarce', 'rare, peu abondant', ['effrayé', 'cicatrisé', 'bon marché']],
  ['B2', 'to overwhelm', 'submerger, accabler', ['surpasser', 'renverser', 'surveiller']],
  ['B2', 'to cope with', 'faire face à', ['copier', 'coopérer avec', 'couper']],
  ['B2', 'an outcome', 'un résultat, une issue', ['une sortie de secours', 'un revenu', 'un exclu']],
  ['B2', 'to blame', 'reprocher, rendre responsable', ['blanchir', 'blesser', 'bégayer']],
  ['B2', 'to assess', 'évaluer', ['assister', 'assurer', 'accéder']],
  ['C1', 'conspicuous', 'voyant, qui attire l\'œil', ['conscient', 'suspect', 'prudent']],
  ['C1', 'to deter', 'dissuader', ['déterrer', 'détériorer', 'déterminer']],
  ['C1', 'meticulous', 'méticuleux', ['ridicule', 'métallique', 'minuscule']],
  ['C1', 'plausible', 'vraisemblable', ['louable', 'agréable', 'pliable']],
  ['C1', 'to alleviate', 'soulager, atténuer', ['élever', 'alléger un texte', 'aggraver']],
  ['C1', 'to hinder', 'entraver, gêner', ['cacher', 'aider', 'indiquer']],
  ['C1', 'tedious', 'fastidieux', ['tendu', 'timide', 'téméraire']],
  ['C1', 'to fathom', 'comprendre, saisir', ['sonder un mensonge', 's\'évanouir', 'façonner']],
  ['C2', 'to obfuscate', 'obscurcir, rendre confus', ['obliger', 'offusquer', 'éclaircir']],
  ['C2', 'ubiquitous', 'omniprésent', ['unique', 'ambigu', 'inutile']],
  ['C2', 'recalcitrant', 'récalcitrant, rebelle', ['recalculé', 'réconcilié', 'répétitif']],
  ['C2', 'perfunctory', 'fait pour la forme, superficiel', ['parfait', 'perforé', 'permanent']],
  ['C2', 'sanguine', 'optimiste', ['sanglant', 'sanguinaire', 'sain']],
  ['C2', 'obsequious', 'obséquieux, servile', ['obsédé', 'obscur', 'obstiné']],
  ['C2', 'pernicious', 'pernicieux, nuisible', ['précieux', 'pertinent', 'perspicace']],
  ['C2', 'inveterate', 'invétéré', ['inventé', 'inversé', 'invertébré']],
];
// [niveau, phrase avec ___, bonne réponse, 3 leurres, règle]
const LT_GRAMMAR = [
  ['B1', 'I ___ to Spain three times in my life.', 'have been', ['went', 'was going', 'am going'], 'Expérience jusqu\'à maintenant : present perfect.'],
  ['B1', 'If it rains tomorrow, we ___ at home.', 'will stay', ['would stay', 'stayed', 'are staying to'], 'Condition réelle : if + présent, will + base.'],
  ['B1', 'She\'s used to ___ up early.', 'getting', ['get', 'got', 'have got'], 'Be used to + -ing.'],
  ['B1', 'I haven\'t seen him ___ Monday.', 'since', ['for', 'from', 'during'], 'Since + point de départ.'],
  ['B1', 'This is the ___ movie I\'ve ever seen.', 'worst', ['worse', 'most bad', 'baddest'], 'Superlatif irrégulier de bad : the worst.'],
  ['B1', 'He asked me where ___.', 'I lived', ['did I live', 'do I live', 'I do live'], 'Question indirecte : ordre sujet + verbe.'],
  ['B2', 'If I ___ about the traffic, I would have left earlier.', 'had known', ['knew', 'would know', 'have known'], 'Irréel du passé : if + had + participe.'],
  ['B2', 'By the time we arrived, the movie ___.', 'had already started', ['already started', 'has already started', 'was already starting'], 'Antériorité dans le passé : plus-que-parfait.'],
  ['B2', 'I wish I ___ more time to practice.', 'had', ['have', 'will have', 'would have had'], 'Wish + prétérit pour un regret présent.'],
  ['B2', 'The report ___ by Friday.', 'must be finished', ['must finish', 'must finishing', 'must to be finished'], 'Passif avec modal : must be + participe.'],
  ['B2', 'She denied ___ the money.', 'taking', ['to take', 'take', 'that took'], 'Deny + -ing.'],
  ['B2', '___ the bad weather, the match went ahead.', 'Despite', ['Although', 'Even though', 'In spite'], 'Despite + nom (in spite OF).'],
  ['C1', '___ had I sat down than the phone rang.', 'No sooner', ['Hardly', 'As soon', 'Barely'], 'No sooner… than (hardly… when).'],
  ['C1', 'It\'s high time we ___ a decision.', 'made', ['make', 'will make', 'have made'], 'It\'s high time + prétérit.'],
  ['C1', '___ I known, I would have acted differently.', 'Had', ['If', 'Should', 'Were'], 'Inversion : had I known = if I had known.'],
  ['C1', 'Not only ___ late, but he also forgot the slides.', 'was he', ['he was', 'he has been', 'did he be'], 'Not only en tête : inversion.'],
  ['C1', 'I\'d rather you ___ tell anyone.', 'didn\'t', ['don\'t', 'won\'t', 'not'], 'I\'d rather + sujet + prétérit.'],
  ['C1', 'She\'s not answering. She must ___ the train.', 'have missed', ['missed', 'be missed', 'had missed'], 'Déduction sur le passé : must have + participe.'],
  ['C2', 'Little ___ that his life was about to change.', 'did he know', ['he knew', 'he did know', 'knew he'], 'Little en tête : inversion avec did.'],
  ['C2', '___ it not for your help, we would have failed.', 'Were', ['Had', 'If', 'Was'], 'Were it not for = sans (inversion figée).'],
  ['C2', 'The proposal, ___ merits are debatable, was approved.', 'whose', ['which', 'of which', 'that\'s'], 'Whose : relatif possessif.'],
  ['C2', 'So severe ___ that the roads were closed.', 'was the storm', ['the storm was', 'the storm has been', 'did the storm'], 'So + adjectif en tête : inversion.'],
  ['C2', 'Should you ___ any questions, do not hesitate to call.', 'have', ['had', 'having', 'to have'], 'Should + sujet + base = if you have.'],
  ['C2', 'He is said ___ a fortune in crypto.', 'to have made', ['to make', 'having made', 'that he made'], 'Passif de rapport sur le passé : to have + participe.'],
];
const LT_ORAL_TASKS = [
  'Task 1 (about 2 minutes): Tell me about a challenge you faced recently at work or in your studies, and how you dealt with it.',
  'Task 2 (about 2 minutes): Some people say video games should be considered an art form. Do you agree? Give arguments and examples, and answer one counter-argument.',
  'Task 3 (about 2 minutes): Imagine you could live in another country for one year. Which one would you choose, what would you do there, and what would be hard for you?',
];

let lt = null;
function ltLoad() { try { return JSON.parse(localStorage.getItem('level_tests') || '[]'); } catch(e) { return []; } }
function ltSave(arr) { try { localStorage.setItem('level_tests', JSON.stringify(arr)); } catch(e) {} }
function ltShuffle(a) { a = a.slice(); for(let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function ltEsc(s) { return typeof crsEsc === 'function' ? crsEsc(s) : String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function ltOpen() {
  const last = ltLoad().slice(-1)[0];
  crsModal(`<div class="pw-sheet"><div class="pw-head"><h3>📝 Test de niveau d'anglais</h3><button type="button" class="pw-x" onclick="crsCloseModal()" aria-label="Fermer">✕</button></div>
    <p class="pw-foot" style="margin:0">Trois parties, environ 25 minutes en tout :</p>
    <div class="c1g-opt" style="cursor:default"><span>📚</span><div><b>Vocabulaire · 32 questions</b><small>Du B1 au C2, y compris des mots que tu n'as pas en cartes.</small></div></div>
    <div class="c1g-opt" style="cursor:default"><span>🧩</span><div><b>Grammaire · 24 questions</b><small>Temps, structures, inversions du B1 au C2.</small></div></div>
    <div class="c1g-opt" style="cursor:default"><span>🎙️</span><div><b>Expression orale · 3 sujets</b><small>Tu t'enregistres et Gemini évalue, puis tu importes le rapport.</small></div></div>
    <p class="pw-foot">Réponds sans chercher : si tu ne sais pas, choisis « Je ne sais pas ». Deviner fausserait ton niveau.</p>
    ${last ? `<p class="pw-foot">Dernier test (${new Date(last.d).toLocaleDateString('fr-FR')}) : vocabulaire ${last.vLevel}, grammaire ${last.gLevel}.</p>` : ''}
    <button class="gbtn" style="width:100%" onclick="ltStart()">${last ? 'Refaire l\'écrit' : 'Commencer'}</button>
    ${last ? '<button class="gbtn ghost" style="width:100%" onclick="ltOral()">🎙️ Passer seulement l\'oral</button>' : ''}</div>`);
}
function ltStart() {
  const order = (arr, mk) => LT_LEVELS.flatMap(L => ltShuffle(arr.filter(x => x[0] === L))).map(mk);
  const q = [
    ...order(LT_VOCAB, x => ({ part: 'v', lvl: x[0], prompt: `Que veut dire <b>${ltEsc(x[1])}</b> ?`, ans: x[2], opts: ltShuffle([x[2], ...x[3]]) })),
    ...order(LT_GRAMMAR, x => ({ part: 'g', lvl: x[0], prompt: ltEsc(x[1]).replace('___', '<b>_____</b>'), ans: x[2], opts: ltShuffle([x[2], ...x[3]]), rule: x[4], full: x[1] })),
  ];
  lt = { q, i: 0, res: [] };
  ltShow();
}
function ltShow() {
  const Q = lt.q[lt.i], n = lt.q.length;
  const part = Q.part === 'v' ? '📚 Vocabulaire' : '🧩 Grammaire';
  crsModal(`<div class="pw-sheet"><div class="pw-head"><h3>${part}</h3><button type="button" class="pw-x" onclick="ltQuit()" aria-label="Arrêter">✕</button></div>
    <div class="lt-bar"><div style="width:${Math.round(lt.i / n * 100)}%"></div></div>
    <div class="lt-count">${lt.i + 1} / ${n}</div>
    <div class="lt-q">${Q.prompt}</div>
    ${Q.opts.map((o, k) => `<button class="c1g-opt lt-opt" onclick="ltAnswer(${k})"><div><b>${ltEsc(o)}</b></div></button>`).join('')}
    <button class="c1g-opt lt-opt lt-idk" onclick="ltAnswer(-1)"><div><b>Je ne sais pas</b></div></button></div>`);
}
function ltAnswer(k) {
  const Q = lt.q[lt.i], given = k < 0 ? null : Q.opts[k];
  lt.res.push({ part: Q.part, lvl: Q.lvl, ok: given === Q.ans, given, ans: Q.ans, q: Q.part === 'v' ? Q.prompt.replace(/<[^>]+>/g, '') : Q.full, rule: Q.rule || '' });
  lt.i++;
  if(lt.i < lt.q.length) ltShow(); else ltFinish();
}
function ltQuit() { if(lt && lt.i > 0 && !confirm('Arrêter le test ? Tes réponses ne seront pas gardées.')) return; lt = null; crsCloseModal(); }
// Niveau d'une partie : le plus haut niveau réussi (≥ 75 %), en partant du B1, sans trou
function ltLevel(res, part) {
  const sc = {}; LT_LEVELS.forEach(L => { const r = res.filter(x => x.part === part && x.lvl === L); sc[L] = { ok: r.filter(x => x.ok).length, n: r.length }; });
  let level = 'B1 non atteint';
  for(const L of LT_LEVELS) { if(sc[L].n && sc[L].ok / sc[L].n >= 0.75) level = L; else break; }
  return { sc, level };
}
function ltFinish() {
  const V = ltLevel(lt.res, 'v'), G = ltLevel(lt.res, 'g');
  const entry = { d: Date.now(), vLevel: V.level, gLevel: G.level, vScore: V.sc, gScore: G.sc,
    wrong: lt.res.filter(x => !x.ok).map(x => ({ part: x.part, lvl: x.lvl, q: x.q, given: x.given, ans: x.ans })) };
  const all = ltLoad(); all.push(entry); ltSave(all);
  const row = (sc) => LT_LEVELS.map(L => `<span class="lt-sc${sc[L].n && sc[L].ok / sc[L].n >= 0.75 ? ' ok' : ''}">${L} ${sc[L].ok}/${sc[L].n}</span>`).join('');
  const wrong = lt.res.filter(x => !x.ok);
  lt = null;
  crsModal(`<div class="pw-sheet"><div class="pw-head"><h3>📝 Ton niveau écrit</h3><button type="button" class="pw-x" onclick="crsCloseModal()" aria-label="Fermer">✕</button></div>
    <div class="lt-res"><b>📚 Vocabulaire : ${V.level}</b><div>${row(V.sc)}</div></div>
    <div class="lt-res"><b>🧩 Grammaire : ${G.level}</b><div>${row(G.sc)}</div></div>
    <p class="pw-foot" style="margin:0">Un niveau est validé avec au moins 75 % de bonnes réponses, en partant du B1.</p>
    ${wrong.length ? `<details class="lt-wrong"><summary>Revoir mes ${wrong.length} erreurs</summary>${wrong.map(x => `<div><b>${ltEsc(x.q)}</b><br>${x.given ? '✗ ' + ltEsc(x.given) + ' · ' : ''}✓ ${ltEsc(x.ans)}${x.rule ? `<br><small>${ltEsc(x.rule)}</small>` : ''}</div>`).join('')}</details>` : ''}
    <button class="gbtn" style="width:100%" onclick="ltOral()">🎙️ Passer à l'oral</button>
    <button class="c1-link" style="align-self:center" onclick="crsCloseModal()">Plus tard</button></div>`);
}
function ltOralPrompt() {
  const P = typeof C1_PLAN !== 'undefined' ? C1_PLAN : { reportFormat: '', reportRules: '' };
  return 'This is a speaking level test. Here is an audio recording of me answering three tasks in American English:\n\n' + LT_ORAL_TASKS.join('\n') +
    '\n\nListen to the whole recording and rate my speaking strictly on the CEFR scale (B1, B2, C1, C2). In POINTS FORTS, add one line for each criterion with its level: range of vocabulary, grammatical accuracy, fluency, coherence, pronunciation. NIVEAU is my overall speaking level. Use THEME: Test de niveau oral. Then give me a report in French, in exactly this format:\n\n' +
    P.reportFormat + '\n\n' + P.reportRules + ' Be strict: C1 means I speak fluently and spontaneously with rare errors, a broad range of idiomatic expressions and little searching for words. Only report what you actually hear in the recording; put everything else under NON VERIFIE.';
}
function ltOral() {
  crsModal(`<div class="pw-sheet"><div class="pw-head"><h3>🎙️ Test oral</h3><button type="button" class="pw-x" onclick="crsCloseModal()" aria-label="Fermer">✕</button></div>
    <p class="pw-foot" style="margin:0">Enregistre un seul vocal où tu réponds aux trois sujets, environ 2 minutes chacun, sans préparer de texte :</p>
    ${LT_ORAL_TASKS.map((t, i) => `<div class="c1g-opt" style="cursor:default"><span>${i + 1}</span><div><small>${ltEsc(t.replace(/^Task \d \(about 2 minutes\): /, ''))}</small></div></div>`).join('')}
    <button class="gbtn" style="width:100%" onclick="ltCopyOral()">📋 Copier la consigne pour Gemini</button>
    <p class="pw-foot">Envoie la consigne à Gemini avec ton vocal, puis importe le rapport avec « 📥 Importer le rapport », comme d'habitude. Il apparaîtra dans ton suivi oral, avec le niveau par critère.</p></div>`);
}
function ltCopyOral() {
  const txt = ltOralPrompt();
  const done = () => { try { showToast('📋 Copié : envoie-le à Gemini avec ton vocal'); } catch(e) {} };
  if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => prompt('Copie ce texte :', txt));
  else prompt('Copie ce texte :', txt);
}
// Boutons du widget C1 : l'écrit d'abord, puis l'oral tant qu'aucun rapport de test oral n'est importé
function ltButtonsHTML() {
  if(!ltLoad().length) return '<div class="c1-row"><button class="c1-btn" onclick="ltOpen()">📝 Test de niveau</button></div>';
  const oral = orLoad().some(r => /test de niveau/i.test(r.theme || ''));
  return `<div class="c1-row">${oral ? '' : '<button class="c1-btn" onclick="ltOral()">🎙️ Test oral de niveau</button>'}<button class="c1-btn ghost" onclick="ltOpen()">📝 ${oral ? 'Test de niveau' : 'Test écrit'}</button></div>`;
}
function ltSummaryHTML() {
  const last = ltLoad().slice(-1)[0];
  return `<button class="c1-link" onclick="ltOpen()">📝 ${last ? `Test de niveau : vocabulaire ${last.vLevel}, grammaire ${last.gLevel} · refaire` : 'Passer le test de niveau'}</button>`;
}
