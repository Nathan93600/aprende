// ¡Aprende! — js/gh-backup.js : Sauvegarde automatique dans un dépôt GitHub privé
// ═══════════════════════════════════════════════
// Un fichier par jour et par appareil : iphone/2026-12-27.json (même contenu que « Exporter »). GitHub garde aussi chaque version.
// La même clé sert à réunir la progression de plusieurs appareils : js/fusion.js
// La clé est saisie par l'utilisateur dans l'appli. Elle reste sur l'appareil : ni exportée, ni synchronisée, ni affichée.
// Règles : dépôt privé obligatoire · jamais de sauvegarde vide · une progression qui a rétréci n'écrase rien sans accord ·
// avant une restauration, l'état actuel est mis de côté · un échec qui dure est signalé.
// ═══════════════════════════════════════════════
const GH_CONF = 'gh_backup', GH_STATE = 'gh_backup_etat';
const GH_GAP = 30 * 60e3, GH_GAP_LEAVE = 10 * 60e3, GH_RETRY = 10 * 60e3;
let _ghBusy = false;

function ghConf() { const c = crsJ(GH_CONF, null); return c && c.repo && c.token ? c : null; }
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
async function ghApi(C, method, path, body, raw, leave) {
  const url = 'https://api.github.com/repos/' + C.repo + (path == null ? '' : '/contents/' + path), ac = new AbortController(), to = setTimeout(() => ac.abort(), 90000);
  try {
    const txt = body ? JSON.stringify(body) : undefined;
    // keepalive : l'envoi continue même si on quitte l'appli (64 Ko au plus). S'il est refusé, envoi normal.
    const live = !!(leave && txt && txt.length < 6e4), go = keepalive => fetch(url, { method, cache: 'no-store', signal: ac.signal, body: txt, ...(keepalive ? { keepalive } : {}),
      headers: { Authorization: 'Bearer ' + C.token, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', ...(body ? { 'Content-Type': 'application/json' } : {}) } });
    let r; try { r = await go(live); } catch(e) { if(!live) throw e; r = await go(false); }
    if(!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; try { e.info = (await r.json()).message || ''; } catch(x) {} throw e; }
    return await r.json();
  } catch(e) { if(e && !e.status) e = { net: true, name: e.name }; throw e; } finally { clearTimeout(to); }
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
async function ghPut(C, path, text, message, sha, leave) {
  const content = await ghB64(text), size = new Blob([text]).size, go = s => ghApi(C, 'PUT', path, { message, content, ...(s ? { sha: s } : {}) }, false, leave);
  let r;
  for(let i = 0; !r; i++) try { r = await go(sha); } catch(e) {
    if((e.status !== 409 && e.status !== 422) || i > 2) throw e;                // le fichier existe déjà ou a changé, ou l'autre appareil écrit au même moment : on reprend la version actuelle
    if(i) await new Promise(ok => setTimeout(ok, 400 * i + Math.random() * 400));
    const cur = (await ghDir(C, path.slice(0, path.lastIndexOf('/')))).find(f => f.path === path); sha = cur && cur.sha;
  }
  if(!r.content || r.content.size !== size) throw { txt: 'La copie sur GitHub est incomplète. Nouvel essai automatique plus tard.' };
  return r.content.sha;
}
// Sauvegardes disponibles, la plus récente d'abord
async function ghList(C) {
  const dirs = (await ghDir(C, '')).filter(d => d.type === 'dir' && !/^(\.|fusion$|rappels$)/.test(d.name)), out = [];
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
    if(!document.hidden || !fuOn()) crsSetJ(GH_STATE, { ...ghState(), err: ghErrText(e), errAt: Date.now() });   // coupée en quittant l'appli : la fusion a déjà envoyé l'essentiel
    if(force) showToast('⚠️ ' + ghErrText(e), 'wrong-toast', 6000);
    return false;
  } finally { _ghBusy = false; ghPaint(); fuNext(); }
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
  if(!C || _ghBusy || navigator.onLine === false || (S.err && now - (S.errAt || 0) < GH_RETRY)) return;
  if(S.sig === ghSig()) return;
  if(now - (S.at || 0) >= (leave ? GH_GAP_LEAVE : GH_GAP) || S.path !== ghDayPath()) return ghBackup();
}
function ghBoot() {
  { const S = ghState(); if(S.wait) { delete S.wait; crsSetJ(GH_STATE, S); } }   // ancienne question « quelle progression garder ? » : remplacée par la fusion
  setTimeout(() => fuTick('boot'), 30);
  setTimeout(() => {
    const S = ghState();
    if(ghConf() && S.err && S.at && Date.now() - S.at > 2 * 864e5) showToast(`⚠️ Pas de sauvegarde GitHub depuis ${Math.floor((Date.now() - S.at) / 864e5)} jours : regarde dans Réglages.`, 'wrong-toast', 7000);
    ghTick(true);
  }, 5000);
  setInterval(() => { if(!document.hidden) fuTick().then(() => ghTick()); }, 60000);
  document.addEventListener('visibilitychange', () => { const h = document.hidden; fuTick(h ? 'hide' : 'show').then(() => ghTick(h)); });
}

// ── Restaurer ──
async function ghRestore(path) {
  const C = ghConf(); if(!C || _ghBusy) return;
  _ghBusy = true; ghMsg('Téléchargement…');
  try {
    const data = await ghRead(C, path), I = ghInfo(data), n = srsRevlogLoad().length;
    if(!data || data.app !== 'aprende' || !I.n) throw { txt: 'Ce fichier n\'est pas une sauvegarde complète.' };
    if(!confirm(`Restaurer la sauvegarde du ${ghDate(I.last)} ?\n\n📥 Sauvegarde : ${I.n} révisions\n📱 Ici : ${n} révisions\n\nTa progression actuelle sera d'abord mise de côté sur GitHub. La fusion avec tes autres appareils sera mise en pause ici.`)) { ghMsg(''); return; }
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
function ghAgo(ts) { const m = Math.round((Date.now() - ts) / 60e3); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : ghDate(ts); }
function ghCardHTML() {
  const C = ghConf(), S = ghState(), n = x => x.toLocaleString('fr-FR'), F = crsJ(FU_KEY, null) || {}, off = _ghBusy ? 'disabled' : '';
  let st, btns;
  if(!C) { st = 'Pour l\'instant, ta progression n\'est que sur cet appareil. Active la sauvegarde pour la garder et la retrouver sur tes autres appareils.'; btns = '<button type="button" class="gbtn" onclick="ghOpenSetup()">Activer</button>'; }
  else {
    const last = S.from ? `Restaurée ${ghDate(S.at)} · ${n(S.n)} révisions` : S.at && S.path ? `Dernière : ${ghDate(S.at)} · ${n(S.n)} révisions` : 'Aucune sauvegarde pour l\'instant.';
    const devs = Object.entries(F.devs || {}).sort((a, b) => b[1] - a[1]).map(([d, t]) => `${fuName(d)} (${ghAgo(t)})`).join(', ');
    const fu = F.off ? '⏸️ En pause après une restauration.' : _ghBusy === 'fusion' ? '⏳ En cours…' : F.err ? '⚠️ ' + crsEsc(F.err) : F.pull ? `✅ À jour ${ghAgo(F.pull)}${devs ? '<br>Avec : ' + devs : '. Aucun autre appareil pour l\'instant.'}` : 'Pas encore faite.';
    st = `<b>Fusion</b> ${fu}</div><div class="gh-s"><b>Sauvegarde</b> ` + (_ghBusy === true ? '⏳ En cours…' : S.err === 'reduit' ? `⚠️ En pause : ta progression a rétréci. ${last}` : S.err ? `⚠️ ${crsEsc(S.err)}<br>${last}` : `${S.at ? '✅ ' : ''}${last}`);
    btns = (F.off ? `<button type="button" class="gbtn" onclick="fuResume()" ${off}>Reprendre la fusion</button>` : `<button type="button" class="gbtn" onclick="ghNow()" ${off}>Synchroniser</button>`) + `<button type="button" class="gbtn ghost" onclick="ghOpenRestore()">Restaurer</button><button type="button" class="gbtn ghost" onclick="ghOpenSetup()" aria-label="Régler la sauvegarde">⚙️</button>`;
  }
  return `<div class="gh-t">☁️ Sauvegarde et fusion</div><div class="gh-s">${st}</div><div class="gh-b">${btns}</div><div class="gh-s gh-u">Place utilisée sur cet appareil : ${storePct()} %</div>`;
}
// Bouton « Synchroniser » : lire les autres, envoyer ce qu'on a, puis une sauvegarde complète
async function ghNow() {
  const r = await fuSync({ pull: true, push: true });
  if(!r) return showToast('⚠️ ' + (fuLoad().err || (navigator.onLine === false ? 'Pas de connexion.' : 'Une synchronisation est déjà en cours.')), 'wrong-toast', 6000);
  if(await ghBackup(true) && !r.n) showToast('✅ Tout est à jour', 'correct-toast');
}
function ghPaint() { const c = document.getElementById('gh-card'); if(c) c.innerHTML = ghCardHTML(); }
function ghOpenSetup() {
  const C = ghConf(), repo = C ? C.repo : ghDefaultRepo(), name = repo.split('/')[1];
  const key = 'https://github.com/settings/personal-access-tokens/new?name=' + encodeURIComponent('Aprende sauvegardes') + '&description=' + encodeURIComponent('Sauvegarde de ma progression') + '&expires_in=366&contents=write';
  ghModal('☁️ Sauvegarde et fusion', `<p class="gh-p">Ta progression est gardée dans un dépôt privé sur GitHub. Si un autre appareil utilise déjà ce dépôt, passe à l'étape 2 : sa progression sera réunie avec celle d'ici.</p>
    <ol class="gh-steps">
      <li><b>Crée un dépôt privé</b><span>Laisse tout comme c'est, puis « Create repository ».</span><a class="gbtn ghost" target="_blank" rel="noopener" href="https://github.com/new?name=${encodeURIComponent(name)}&visibility=private">Ouvrir GitHub</a></li>
      <li><b>Crée une clé pour ce dépôt seulement</b><span>Dans « Repository access », choisis « Only select repositories », puis <b>${crsEsc(name)}</b>. Le reste est déjà rempli. Génère la clé et copie-la.</span><a class="gbtn ghost" target="_blank" rel="noopener" href="${crsEsc(key)}">Créer la clé</a></li>
      <li><b>Colle la clé ici</b><span>Elle reste sur cet appareil. Ne l'envoie à personne, même pas à Claude.</span>
        <input type="password" id="gh-token" class="pw-inp" placeholder="github_pat_…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="Clé GitHub">
        <label class="gh-l">Dépôt<input type="text" id="gh-repo" class="pw-inp small" value="${crsEsc(repo)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label></li>
    </ol>
    <div id="gh-msg" class="gh-msg"></div>
    <button type="button" class="gbtn" id="gh-go" onclick="ghConnect()">${C ? 'Remplacer la clé' : 'Activer'}</button>
    ${C ? '<button type="button" class="gbtn ghost" onclick="ghOff()">Désactiver sur cet appareil</button>' : ''}`);
}
function ghOff() {
  if(!confirm('Arrêter la sauvegarde et la fusion ?\n\nLes sauvegardes déjà sur GitHub restent. Pense à supprimer la clé dans les réglages de GitHub.')) return;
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
    crsSetJ(GH_CONF, C); crsSetJ(GH_STATE, {}); fuReset();
    ghMsg('Lecture de tes autres appareils…');
    const r = await fuSync({ pull: true, push: true });
    if(!r) throw { txt: fuLoad().err || 'La fusion n\'a pas pu se faire. Nouvel essai automatique plus tard.' };
    if(!srsRevlogLoad().length) { ghMsg('✅ C\'est activé. Il n\'y a pas encore de progression à sauvegarder.'); return; }
    ghMsg('Sauvegarde…');
    if(await ghBackup(true)) closeModal('gh-modal'); else ghMsg('⚠️ ' + (ghState().err || 'Sauvegarde impossible.'));
  } catch(e) { ghMsg('⚠️ ' + ghErrText(e)); }
  finally { go.disabled = false; ghPaint(); }
}
