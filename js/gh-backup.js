// ¡Aprende! — js/gh-backup.js : Sauvegarde automatique dans un dépôt GitHub privé
// ═══════════════════════════════════════════════
// Un fichier par jour et par appareil : iphone/2026-12-27.json (même contenu que « Exporter »). GitHub garde aussi chaque version.
// La clé est saisie par l'utilisateur dans l'appli. Elle reste sur l'appareil : ni exportée, ni synchronisée, ni affichée.
// Règles : dépôt privé obligatoire · jamais de sauvegarde vide · une progression qui a rétréci n'écrase rien sans accord ·
// avant une restauration, l'état actuel est mis de côté · un échec qui dure est signalé.
// ═══════════════════════════════════════════════
const GH_CONF = 'gh_backup', GH_STATE = 'gh_backup_etat';
const GH_GAP = 30 * 60e3, GH_GAP_LEAVE = 10 * 60e3, GH_RETRY = 10 * 60e3;
let _ghBusy = false;

function ghAvailable() { return typeof SYNC_LOCAL_MODE === 'undefined' || SYNC_LOCAL_MODE; }   // en ligne (Firebase), tout est déjà sauvegardé
function ghConf() { const c = crsJ(GH_CONF, null); return ghAvailable() && c && c.repo && c.token ? c : null; }
function ghState() { const s = crsJ(GH_STATE, null); return s && typeof s === 'object' ? s : {}; }
function ghSetState(s) { crsSetJ(GH_STATE, s); ghPaint(); }
function ghDevice() { const u = navigator.userAgent; return /iPhone|iPod/.test(u) ? 'iphone' : /iPad/.test(u) ? 'ipad' : /Android/.test(u) ? 'android' : 'ordinateur'; }
function ghDefaultRepo() { const m = location.hostname.match(/^([\w-]+)\.github\.io$/); return (m ? m[1] : 'ton-compte') + '/aprende-sauvegardes'; }
function ghDayPath() { return ghDevice() + '/' + dayKeyOf() + '.json'; }
function ghSig() {   // change dès qu'il y a quelque chose de nouveau à sauvegarder
  const L = srsRevlogLoad();
  return [L.length, L.length ? L[L.length - 1][1] : 0].concat(['oral_reports', 'pending_words', 'crs_prog', 'crs_added', 'level_tests', 'extra_srs'].map(k => (localStorage.getItem(k) || '').length)).join();
}

// ── API GitHub ──
async function ghApi(C, method, path, body, raw) {
  const url = 'https://api.github.com/repos/' + C.repo + (path == null ? '' : '/contents/' + path), ac = new AbortController(), to = setTimeout(() => ac.abort(), 90000);
  try {
    const r = await fetch(url, { method, cache: 'no-store', signal: ac.signal, body: body ? JSON.stringify(body) : undefined,
      headers: { Authorization: 'Bearer ' + C.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) } });
    if(!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; try { e.info = (await r.json()).message || ''; } catch(x) {} throw e; }
    return await r.json();
  } finally { clearTimeout(to); }
}
function ghErrText(e) {
  if(e && e.txt) return e.txt;
  const s = e && e.status, i = (e && e.info) || '';
  if(s === 401) return 'La clé est refusée : elle a expiré ou elle est incomplète. Crée-en une nouvelle.';
  if(s === 403 && /rate limit/i.test(i)) return 'GitHub demande d\'attendre un peu. Nouvel essai automatique plus tard.';
  if(s === 403) return 'La clé n\'a pas le droit d\'écrire. Il faut « Contents : Read and write ».';
  if(s === 404) return 'Dépôt introuvable avec cette clé. Vérifie son nom, et qu\'il est bien coché dans la clé.';
  if(s >= 500) return 'GitHub ne répond pas bien en ce moment. Nouvel essai automatique plus tard.';
  if(s) return 'GitHub a répondu « ' + (i || s) + ' ».';
  return 'Pas de connexion à GitHub. Nouvel essai automatique plus tard.';
}
function ghB64(text) { return new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(',') + 1)); f.onerror = () => ko(f.error); f.readAsDataURL(new Blob([text])); }); }
async function ghDir(C, dir) { try { const r = await ghApi(C, 'GET', dir); return Array.isArray(r) ? r : []; } catch(e) { if(e.status === 404) return []; throw e; } }   // dépôt vide ou dossier absent
async function ghPut(C, path, text, message, sha) {
  const content = await ghB64(text), size = new Blob([text]).size, go = s => ghApi(C, 'PUT', path, { message, content, ...(s ? { sha: s } : {}) });
  let r;
  try { r = await go(sha); } catch(e) {
    if(e.status !== 409 && e.status !== 422) throw e;                      // le fichier existe déjà ou a changé : on prend sa version actuelle
    const cur = (await ghDir(C, path.split('/')[0])).find(f => f.path === path); r = await go(cur && cur.sha);
  }
  if(!r.content || r.content.size !== size) throw { txt: 'La copie sur GitHub est incomplète. Nouvel essai automatique plus tard.' };
  return r.content.sha;
}
// Sauvegardes disponibles, la plus récente d'abord
async function ghList(C) {
  const dirs = (await ghDir(C, '')).filter(d => d.type === 'dir'), out = [];
  for(const d of dirs) (await ghDir(C, d.path)).forEach(f => { const m = f.name.match(/^(avant-restauration-)?(\d{4}-\d{2}-\d{2})(-\d{4})?\.json$/); if(m) out.push({ path: f.path, dev: d.name, day: m[2], time: m[3] || '', safe: !!m[1], size: f.size }); });
  return out.sort((a, b) => (b.day + b.time).localeCompare(a.day + a.time));
}
function ghRead(C, path) { return ghApi(C, 'GET', path, null, true); }
function ghInfo(d) { const L = (d && d.srs_revlog) || []; return { n: L.length, last: L.length ? L[L.length - 1][1] : 0 }; }

// ── Sauvegarder ──
async function ghBackup(force) {
  const C = ghConf(); if(!C || _ghBusy) return false;
  const S = ghState(), n = srsRevlogLoad().length, c = Object.values(srsLoad()).filter(x => x && x.reps > 0).length;
  if(!n) { if(force) showToast('Rien à sauvegarder pour l\'instant', 'wrong-toast'); return false; }
  if((S.n && n < S.n * 0.9) || (S.c && c < S.c * 0.9)) {   // progression bien plus petite que la dernière sauvegarde : quelque chose s'est perdu ?
    if(!force) { if(S.err !== 'reduit') { ghSetState({ ...S, err: 'reduit', errAt: Date.now() }); showToast('⚠️ Ta progression a rétréci : sauvegarde automatique en pause. Regarde dans Réglages.', 'wrong-toast', 7000); } return false; }
    if(!confirm(`Ta dernière sauvegarde contient ${S.n} révisions et ${S.c || 0} cartes étudiées. Ici : ${n} et ${c}.\n\nSauvegarder quand même l'état actuel ?`)) return false;
  }
  _ghBusy = true; ghPaint();
  try {
    const data = buildProgressExport(), sig = ghSig(), path = ghDayPath();
    const sha = await ghPut(C, path, JSON.stringify(data), `Sauvegarde ${path} : ${n} révisions`, S.path === path ? S.sha : undefined);
    crsSetJ(GH_STATE, { at: Date.now(), n, c, sig, path, sha });
    await ghOldCopies(C);
    if(force) showToast('☁️ Progression sauvegardée sur GitHub', 'correct-toast');
    return true;
  } catch(e) {
    console.warn('[Aprende] sauvegarde GitHub', e && (e.status || e.name || e.txt));
    crsSetJ(GH_STATE, { ...ghState(), err: ghErrText(e), errAt: Date.now() });
    if(force) showToast('⚠️ ' + ghErrText(e), 'wrong-toast', 6000);
    return false;
  } finally { _ghBusy = false; ghPaint(); }
}
// Vieilles copies de l'ancien algorithme (« …_backup_sm2 ») : déplacées sur GitHub, puis retirées du téléphone
async function ghOldCopies(C) {
  for(const k of ['srs_data_backup_sm2', 'pron_srs_backup_sm2', 'grammar_srs_backup_sm2']) {
    const v = localStorage.getItem(k); if(!v) continue;
    try { await ghPut(C, ghDevice() + '/ancien-' + k + '.json', v, 'Ancienne copie ' + k); localStorage.removeItem(k); } catch(e) { return; }
  }
}
function ghTick(leave) {
  const C = ghConf(), S = ghState(), now = Date.now();
  if(!C || S.wait || _ghBusy || navigator.onLine === false || (S.err && now - (S.errAt || 0) < GH_RETRY)) return;
  if(S.sig === ghSig()) return;
  if(now - (S.at || 0) >= (leave ? GH_GAP_LEAVE : GH_GAP) || S.path !== ghDayPath()) return ghBackup();
}
function ghBoot() {
  if(!ghAvailable()) return;
  setTimeout(() => {
    const S = ghState();
    if(ghConf() && S.err && S.at && Date.now() - S.at > 2 * 864e5) showToast(`⚠️ Pas de sauvegarde GitHub depuis ${Math.floor((Date.now() - S.at) / 864e5)} jours : regarde dans Réglages.`, 'wrong-toast', 7000);
    ghTick(true);
  }, 5000);
  setInterval(() => { if(!document.hidden) ghTick(); }, 60000);
  document.addEventListener('visibilitychange', () => ghTick(document.hidden));
}

// ── Restaurer ──
async function ghRestore(path) {
  const C = ghConf(); if(!C || _ghBusy) return;
  _ghBusy = true; ghMsg('Téléchargement…');
  try {
    const data = await ghRead(C, path), I = ghInfo(data), n = srsRevlogLoad().length;
    if(!data || data.app !== 'aprende' || !I.n) throw { txt: 'Ce fichier n\'est pas une sauvegarde complète.' };
    if(!confirm(`Restaurer la sauvegarde du ${ghDate(I.last)} ?\n\n📥 Sauvegarde : ${I.n} révisions\n📱 Ici : ${n} révisions\n\nTa progression actuelle sera d'abord mise de côté sur GitHub.`)) { ghMsg(''); return; }
    if(n) { const t = new Date(), p = x => String(x).padStart(2, '0'); await ghPut(C, `${ghDevice()}/avant-restauration-${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}.json`, JSON.stringify(buildProgressExport()), `Avant restauration : ${n} révisions`); }
    importData(data, true);
    crsSetJ(GH_STATE, { at: Date.now(), n: I.n, sig: ghSig(), from: true });
    closeModal('gh-modal');
  } catch(e) { ghMsg('⚠️ ' + ghErrText(e)); }
  finally { _ghBusy = false; ghPaint(); }
}
async function ghOpenRestore() {
  const C = ghConf(); if(!C) return;
  ghModal('📂 Restaurer', '<div id="gh-list" class="gh-p">Recherche des sauvegardes…</div><div id="gh-msg" class="gh-msg"></div>');
  try {
    const L = (await ghList(C)).slice(0, 30), box = document.getElementById('gh-list'); if(!box) return;
    box.innerHTML = L.length ? L.map(f => `<button type="button" class="gh-row" data-p="${crsEsc(f.path)}" onclick="ghRestore(this.dataset.p)"><b>${ghDay(f.day)}${f.time ? ' · ' + f.time.slice(1, 3) + ' h ' + f.time.slice(3) : ''}</b><span>${f.safe ? 'avant une restauration · ' : ''}${crsEsc(f.dev)} · ${(f.size / 1e6).toFixed(1).replace('.', ',')} Mo</span></button>`).join('') : 'Aucune sauvegarde pour l\'instant.';
  } catch(e) { ghMsg('⚠️ ' + ghErrText(e)); }
}

// ── Réglage ──
function ghDay(k) { return new Date(k + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'long' }); }
function ghDate(ts) { const d = new Date(ts), h = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h '), n = dayDiff(ts, Date.now()); return (n === 0 ? 'aujourd\'hui' : n === 1 ? 'hier' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })) + ' à ' + h; }
function ghMsg(t) { const m = document.getElementById('gh-msg'); if(m) m.textContent = t; }
function ghModal(title, body) { showGenericModal('gh-modal', `<div class="gh"><div class="lz-top"><b>${title}</b><button type="button" class="pw-x" onclick="closeModal('gh-modal')" aria-label="Fermer">✕</button></div>${body}</div>`); }
function ghCardHTML() {
  if(!ghAvailable()) return '';
  const C = ghConf(), S = ghState(), n = x => x.toLocaleString('fr-FR');
  let st, btns;
  if(!C) { st = 'Pour l\'instant, ta progression n\'est que sur cet appareil.'; btns = '<button type="button" class="gbtn" onclick="ghOpenSetup()">Activer</button>'; }
  else if(S.wait) { st = '⚠️ Choisis quelle progression garder.'; btns = '<button type="button" class="gbtn" onclick="ghAskWhich()">Choisir</button>'; }
  else {
    const last = S.from ? `Restaurée ${ghDate(S.at)} · ${n(S.n)} révisions` : S.at && S.path ? `Dernière : ${ghDate(S.at)} · ${n(S.n)} révisions` : 'Aucune sauvegarde pour l\'instant.';
    st = _ghBusy ? '⏳ Sauvegarde en cours…' : S.err === 'reduit' ? `⚠️ En pause : ta progression a rétréci. ${last}` : S.err ? `⚠️ ${crsEsc(S.err)}<br>${last}` : `${S.at ? '✅ ' : ''}${last}`;
    btns = `<button type="button" class="gbtn" onclick="ghBackup(true)" ${_ghBusy ? 'disabled' : ''}>Sauvegarder</button><button type="button" class="gbtn ghost" onclick="ghOpenRestore()">Restaurer</button><button type="button" class="gbtn ghost" onclick="ghOpenSetup()" aria-label="Régler la sauvegarde">⚙️</button>`;
  }
  return `<div class="gh-t">☁️ Sauvegarde automatique</div><div class="gh-s">${st}</div><div class="gh-b">${btns}</div><div class="gh-s gh-u">Place utilisée sur cet appareil : ${storePct()} %</div>`;
}
function ghPaint() { const c = document.getElementById('gh-card'); if(c) c.innerHTML = ghCardHTML(); }
function ghOpenSetup() {
  const C = ghConf(), repo = C ? C.repo : ghDefaultRepo(), name = repo.split('/')[1];
  const key = 'https://github.com/settings/personal-access-tokens/new?name=' + encodeURIComponent('Aprende sauvegardes') + '&description=' + encodeURIComponent('Sauvegarde de ma progression') + '&expires_in=366&contents=write';
  ghModal('☁️ Sauvegarde automatique', `
    <ol class="gh-steps">
      <li><b>Crée un dépôt privé</b><span>Laisse tout comme c'est, puis « Create repository ».</span><a class="gbtn ghost" target="_blank" rel="noopener" href="https://github.com/new?name=${encodeURIComponent(name)}&visibility=private">Ouvrir GitHub</a></li>
      <li><b>Crée une clé pour ce dépôt seulement</b><span>Dans « Repository access », choisis « Only select repositories », puis <b>${crsEsc(name)}</b>. Le reste est déjà rempli. Génère la clé et copie-la.</span><a class="gbtn ghost" target="_blank" rel="noopener" href="${crsEsc(key)}">Créer la clé</a></li>
      <li><b>Colle la clé ici</b><span>Elle reste sur cet appareil. Ne l'envoie à personne, même pas à Claude.</span>
        <input type="password" id="gh-token" class="pw-inp" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Clé GitHub">
        <label class="gh-l">Dépôt<input type="text" id="gh-repo" class="pw-inp small" value="${crsEsc(repo)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label></li>
    </ol>
    <div id="gh-msg" class="gh-msg"></div>
    <button type="button" class="gbtn" id="gh-go" onclick="ghConnect()">${C ? 'Remplacer la clé' : 'Activer la sauvegarde'}</button>
    ${C ? '<button type="button" class="gbtn ghost" onclick="ghOff()">Désactiver sur cet appareil</button>' : ''}`);
}
function ghOff() {
  if(!confirm('Arrêter la sauvegarde automatique ?\n\nLes sauvegardes déjà sur GitHub restent. Pense à supprimer la clé dans les réglages de GitHub.')) return;
  localStorage.removeItem(GH_CONF); localStorage.removeItem(GH_STATE); closeModal('gh-modal'); ghPaint();
}
async function ghConnect() {
  const token = document.getElementById('gh-token').value.trim(), repo = document.getElementById('gh-repo').value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/(\.git)?\/*$/, '');
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo)) return ghMsg('⚠️ Le dépôt s\'écrit « compte/nom ».');
  if(/^gh[a-z]_/.test(token)) return ghMsg('⚠️ Cette clé ouvre tous tes dépôts. Crée plutôt une clé limitée, avec le bouton de l\'étape 2.');
  if(!/^github_pat_\w{20,}$/.test(token)) return ghMsg('⚠️ La clé commence par « github_pat_ ». Copie-la en entier.');
  const C = { repo, token }, go = document.getElementById('gh-go'); go.disabled = true; ghMsg('Vérification…');
  try {
    const R = await ghApi(C, 'GET', null);
    if(R.private !== true) throw { txt: 'Ce dépôt est public : tout le monde verrait ta progression. Rends-le privé dans ses réglages GitHub.' };
    const last = (await ghList(C)).find(f => !f.safe), mine = ghInfo({ srs_revlog: srsRevlogLoad() });
    const I = last ? ghInfo(await ghRead(C, last.path)) : null, better = I && (I.last > mine.last || I.n > mine.n);
    crsSetJ(GH_CONF, C); crsSetJ(GH_STATE, better ? { wait: { path: last.path, n: I.n, last: I.last } } : {});
    if(better) return ghAskWhich();
    ghMsg('Première sauvegarde…');
    if(await ghBackup(true)) closeModal('gh-modal'); else ghMsg('⚠️ ' + (ghState().err || 'Pas encore de progression à sauvegarder.'));
  } catch(e) { ghMsg('⚠️ ' + ghErrText(e)); }
  finally { go.disabled = false; ghPaint(); }
}
// Une sauvegarde plus complète existe déjà (nouveau téléphone, données perdues…) : ne rien écraser sans demander
function ghAskWhich() {
  const w = ghState().wait; if(!w) return;
  ghModal('☁️ Quelle progression garder ?', `<p class="gh-p">GitHub a une sauvegarde plus complète que cet appareil.</p>
    <button type="button" class="gbtn" data-p="${crsEsc(w.path)}" onclick="ghRestore(this.dataset.p)">Restaurer GitHub · ${w.n.toLocaleString('fr-FR')} révisions, ${ghDate(w.last)}</button>
    <button type="button" class="gbtn ghost" onclick="ghKeepMine()">Garder cet appareil · ${srsRevlogLoad().length.toLocaleString('fr-FR')} révisions</button><div id="gh-msg" class="gh-msg"></div>`);
}
async function ghKeepMine() { crsSetJ(GH_STATE, {}); if(await ghBackup(true)) closeModal('gh-modal'); else ghMsg('⚠️ ' + (ghState().err || 'Sauvegarde impossible.')); }
