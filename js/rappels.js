// ¡Aprende! — js/rappels.js : rappels de révision, même appli fermée
// ═══════════════════════════════════════════════
// Une page web ne peut pas programmer de notification sur iPhone : il faut qu'un serveur l'envoie. Ici, c'est le dépôt privé des sauvegardes :
//   1. l'appli écrit, en tête de chaque envoi de fusion, les cartes qu'il reste par langue, aujourd'hui et les jours suivants (rpForecast) ;
//   2. elle dépose rappels/<appareil>.json : abonnement du navigateur, heures de chaque langue, clé créée ici et qui ne sert qu'à cela ;
//   3. GitHub Actions lance tools/rappels.js toutes les heures de la journée et envoie une notification par langue où il reste des cartes.
// Chaque langue a son interrupteur, ses heures et sa notification. Langue finie pour aujourd'hui : pas de notification.
// ═══════════════════════════════════════════════
const RP_KEY = 'rappels', RP_HOURS = [9, 13, 18, 21], RP_LANGS = { en: ['🇺🇸', 'Anglais'], es: ['🇪🇸', 'Espagnol'], ln: ['🇨🇩', 'Lingala'] }, RP_DAYS = 6;
let _rpOpen = '', _rpBusy = false, _rpTimer = null, _rpMsg = '';

function rpLoad() { const R = crsJ(RP_KEY, null) || {}; return { on: false, off: [], ...R, h: { es: RP_HOURS, en: RP_HOURS, ln: RP_HOURS, ...R.h } }; }
function rpSave(R) { crsSetJ(RP_KEY, R); }

// ── Cartes restantes ── le même nombre que dans Réviser, par langue, pour aujourd'hui et les jours suivants
function rpForecast(days) {
  const keep = { ...srsState }, cu = ['es', 'en', 'ln'].map(l => ['srs_catchup_' + l, localStorage.getItem('srs_catchup_' + l)]), T = Date.now, j = {};
  try {
    for(let d = 0; d < days; d++) {
      const at = d ? dayAdd(dayStart(T()), d) + 36e5 * 8 : T(); Date.now = () => at;             // les jours suivants, vus à midi
      const o = j[dayKeyOf(at)] = {};
      for(const l in RP_LANGS) { Object.assign(srsState, { lang: l, sessionFilter: null, currentCard: null, forceKey: null, skipped: [], _catchupExtra: d ? 0 : keep._catchupExtra, _extraNew: d ? 0 : keep._extraNew }); srsBuildQueue(l); o[l] = [srsState.typeCount.all, Math.min(srsState.counts.newC, srsState.typeCount.all)]; }
    }
  } finally {
    Date.now = T; for(const k in srsState) if(!(k in keep)) delete srsState[k]; Object.assign(srsState, keep);
    cu.forEach(([k, v]) => v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v));
  }
  return { p: +(dkPace() / 1000).toFixed(1), j };
}

// ── Abonnement ──
function rpBlocked() {   // pourquoi ce n'est pas possible ici, avec la marche à suivre
  if(!ghConf()) return 'Active d\'abord « Sauvegarde et fusion », plus bas : c\'est ton dépôt privé qui envoie les rappels.';
  if(!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return /iPhone|iPad|iPod/.test(navigator.userAgent) && !navigator.standalone ? 'Sur iPhone, ouvre l\'appli depuis son icône sur l\'écran d\'accueil (Partager → « Sur l\'écran d\'accueil »), puis reviens ici.' : 'Ce navigateur ne sait pas recevoir de notifications.';
  if(Notification.permission === 'denied') return 'Les notifications sont bloquées. Autorise-les pour ¡Aprende! dans les réglages de ton appareil, puis reviens ici.';
  return '';
}
const rpB64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), rpBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function rpSubscribe(R) {
  if(!R.jwk) { const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); R.pub = rpB64(await crypto.subtle.exportKey('raw', k.publicKey)); const j = await crypto.subtle.exportKey('jwk', k.privateKey); R.jwk = { kty: j.kty, crv: j.crv, x: j.x, y: j.y, d: j.d }; }
  const pm = (await navigator.serviceWorker.ready).pushManager; let s = await pm.getSubscription();
  if(s && s.options && s.options.applicationServerKey && rpB64(s.options.applicationServerKey) !== R.pub) { await s.unsubscribe(); s = null; }
  s = s || await pm.subscribe({ userVisibleOnly: true, applicationServerKey: rpBytes(R.pub) });
  const o = s.toJSON(), sub = { endpoint: o.endpoint, keys: o.keys }, moved = !R.sub || R.sub.endpoint !== sub.endpoint; R.sub = sub; return moved;
}
// Dépose les réglages dans le dépôt privé ; s'ils n'ont pas pu partir, nouvel essai à la prochaine ouverture
async function rpSend() {
  const C = ghConf(); let R = rpLoad(); if(!C) return false;
  R.dirty = true; rpSave(R);
  for(let i = 0; _ghBusy && i < 150; i++) await new Promise(ok => setTimeout(ok, 200));
  if(_ghBusy) return false;
  _ghBusy = true;
  try {
    R = rpLoad(); const id = fuLoad().id, D = { app: 'aprende', on: R.on, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, h: R.h, off: R.off, test: R.test || 0, ...(R.on ? { sub: R.sub, pub: R.pub, jwk: R.jwk } : {}) };
    await ghPut(C, `rappels/${id}.json`, JSON.stringify(D), 'Rappels : réglages ' + id);
    const N = rpLoad(); delete N.dirty; delete N.err; rpSave(N); return true;
  } catch(e) { const N = rpLoad(); N.err = ghErrText(e); rpSave(N); return false; }
  finally { _ghBusy = false; fuNext(); }
}

// ── Réglages ──
async function rpToggle(on) {
  const R = rpLoad(), s = notifGet();
  if(!on) { R.on = false; rpSave(R); notifSave({ ...s, enabled: false }); cancelReminder(); _rpMsg = ''; rpPaint(); updateNotifDot(); rpSend(); try { const x = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if(x) await x.unsubscribe(); } catch(e) {} return; }
  const why = rpBlocked(); if(why) { _rpMsg = '⚠️ ' + why; return rpPaint(); }
  const ok = await Notification.requestPermission(); if(ok !== 'granted') { _rpMsg = '⚠️ ' + (rpBlocked() || 'Sans ton accord, aucun rappel ne peut arriver.'); return rpPaint(); }
  _rpBusy = true; _rpMsg = '⏳ Activation…'; rpPaint();
  try { await rpSubscribe(R); R.on = true; rpSave(R); notifSave({ ...s, enabled: true }); scheduleReminder(notifGet()); updateNotifDot(); await rpTest(); }
  catch(e) { console.warn('[Aprende] rappels', e); _rpMsg = '⚠️ L\'abonnement aux notifications a échoué. Vérifie ta connexion et réessaie.'; }
  finally { _rpBusy = false; rpPaint(); }
}
// Vrai essai : la demande passe par GitHub, comme les rappels. On attend sa réponse pour confirmer.
async function rpTest() {
  const R = rpLoad(); R.test = Date.now(); rpSave(R); _rpMsg = '⏳ Demande envoyée à GitHub…'; rpPaint();
  await fuSync({ push: true }); if(!await rpSend()) { _rpMsg = '⚠️ ' + (rpLoad().err || 'Envoi impossible pour l\'instant.') + ' Nouvel essai à la prochaine ouverture.'; return rpPaint(); }
  _rpMsg = '⏳ Tes notifications arrivent dans une minute environ.'; rpPaint(); rpWait(R.test, 0);
}
function rpWait(test, n) {
  clearTimeout(_rpTimer); _rpTimer = setTimeout(async () => {
    const C = ghConf(); if(!C || rpLoad().test !== test) return;
    try { const S = await ghRead(C, 'rappels/envoye.json'), id = fuLoad().id; if(S && (S.test || {})[id] === test) { _rpMsg = S.err && S.err.dev === id && S.err.at > test ? `⚠️ GitHub a répondu, mais la notification a été refusée (code ${S.err.status}). Dis-le à Claude.` : '✅ Essai envoyé.'; return rpPaint(); } } catch(e) {}
    if(n < 7) return rpWait(test, n + 1);
    _rpMsg = '⚠️ GitHub n\'a pas encore répondu. Si rien n\'arrive d\'ici 10 minutes, dis-le à Claude.'; rpPaint();
  }, n ? 25e3 : 35e3);
}
function rpLater() { rpPaint(); clearTimeout(_rpTimer); _rpTimer = setTimeout(rpSend, 2500); }   // plusieurs touches de suite : un seul envoi
function rpLang(l, on) { const R = rpLoad(); R.off = R.off.filter(x => x !== l).concat(on ? [] : [l]); if(on && !R.h[l].length) R.h[l] = RP_HOURS; rpSave(R); _rpMsg = ''; rpLater(); }
function rpHour(l, h) { const R = rpLoad(), a = R.h[l]; R.h[l] = (a.includes(h) ? a.filter(x => x !== h) : a.concat(h)).sort((x, y) => x - y); if(!R.h[l].length) R.off = R.off.filter(x => x !== l).concat(l); else R.off = R.off.filter(x => x !== l); rpSave(R); _rpMsg = ''; rpLater(); }
function rpNext(R) {   // prochain rappel, toutes langues
  const now = new Date(Date.now()), m = now.getHours() + now.getMinutes() / 60, H = [...new Set(Object.keys(RP_LANGS).filter(l => !R.off.includes(l)).flatMap(l => R.h[l]))].sort((a, b) => a - b); if(!H.length) return '';
  const h = H.find(x => x > m); return h === undefined ? `demain vers ${H[0]} h` : `vers ${h} h`;
}
function rpCardHTML() {
  const R = rpLoad(), sw = (id, on, f, name) => `<label class="notif-toggle"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${_rpBusy ? 'disabled' : ''} onchange="${f}" aria-label="${name}"><span class="notif-slider"></span></label>`;
  const rows = R.on ? Object.entries(RP_LANGS).map(([l, [f, n]]) => { const on = !R.off.includes(l), H = R.h[l];
    return `<div class="rp-l${on ? '' : ' off'}"><button type="button" class="rp-n" onclick="_rpOpen = _rpOpen === '${l}' ? '' : '${l}'; rpPaint()" aria-expanded="${_rpOpen === l}"><b>${f} ${n}</b><span>${on ? H.map(h => h + ' h').join(' · ') : 'aucun rappel'} ${_rpOpen === l ? '▴' : '▾'}</span></button>${sw('rp-' + l, on, `rpLang('${l}', this.checked)`, 'Rappels ' + n)}</div>
      ${_rpOpen === l ? `<div class="rp-hs">${Array.from({ length: 15 }, (_, i) => i + 8).map(h => `<button type="button" class="${on && H.includes(h) ? 'on' : ''}" aria-pressed="${on && H.includes(h)}" onclick="rpHour('${l}', ${h})">${h} h</button>`).join('')}</div>` : ''}`; }).join('') : '';
  const next = R.on ? rpNext(R) : '', st = _rpMsg || (R.err ? '⚠️ ' + crsEsc(R.err) : next ? `✅ Prochain rappel ${next}, s'il te reste des cartes.` : '');
  return `<div class="rp-h"><div><div class="gh-t">⏰ Rappels de révision</div><div class="gh-s">Même appli fermée : une notification par langue, avec les cartes qu'il te reste. Rien si la langue est finie.</div></div>${sw('rp-on', R.on, 'rpToggle(this.checked)', 'Rappels de révision')}</div>
    ${rows}${st ? `<div class="gh-s rp-st">${st}</div>` : ''}${R.on ? `<div class="gh-b"><button type="button" class="gbtn ghost" onclick="rpTest()" ${_rpBusy ? 'disabled' : ''}>🧪 Faire un essai</button></div>` : ''}`;
}
function rpPaint() { document.querySelectorAll('.rp-card').forEach(c => { c.innerHTML = rpCardHTML(); }); }

// ── Démarrage ── l'abonnement peut changer ou disparaître (iOS, réinstallation) : on le vérifie à chaque ouverture
async function rpBoot() {
  const go = l => { if(RP_LANGS[l]) { try { crsCloseModal(); } catch(e) {} currentLang = l; openSRS(l); } }, q = new URLSearchParams(location.search).get('reviser');
  if(q) { history.replaceState(null, '', location.pathname + location.hash); go(q); }
  if('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if(e.data && e.data.type === 'OPEN_SRS') fuReady().then(() => go(e.data.lang)); });
  const R = rpLoad(); if(!R.on || !ghConf()) return;
  try {
    if(rpBlocked() || Notification.permission !== 'granted') { R.err = rpBlocked() || 'Les notifications ne sont plus autorisées sur cet appareil.'; return rpSave(R); }
    const moved = await rpSubscribe(R); delete R.err; rpSave(R); if(moved || R.dirty) await rpSend();
  } catch(e) { console.warn('[Aprende] rappels', e); }
}
