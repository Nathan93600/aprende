// ¡Aprende! — js/revlog.js : Historique des révisions, stocké en format compact
// ═══════════════════════════════════════════════
// Entrée : [clé, horodatage ms, note 0-3, type (0 nouvelle · 1 apprentissage · 2 révision · 3 réapprentissage), intervalle j, durée ms]
// L'iPhone limite le stockage d'un site à environ 2,5 millions de caractères. En JSON, une révision en prend 45 ; ici, une dizaine.
// Format de « srs_revlog_z » : en-tête JSON { v, n, t, b, k: [clés] } (nombre de révisions, dernière date, longueur : contrôlés à la lecture), un retour à la ligne, puis 4 nombres par révision :
// numéro de la clé · temps depuis la précédente · intervalle × 16 + note × 4 + type · durée.
// Nombres en base 47, avec deux alphabets en alternance (codes 33-79 puis 80-126) : pas besoin de séparateur.
// L'ancien format (« srs_revlog », JSON) reste lu, et reste utilisé en mode en ligne (Firebase).
// ═══════════════════════════════════════════════
const RV_KEY = 'srs_revlog', RV_KEY_Z = 'srs_revlog_z', RV_BAD = 'srs_revlog_illisible';
let _rvCache = null, _rvEnc = null;   // _rvEnc : état du dernier encodage, pour n'ajouter que les nouvelles révisions

function rvNum(n, o) { let s = ''; do { s = String.fromCharCode(o + n % 47) + s; n = Math.floor(n / 47); } while(n); return s; }
function rvIsInt(x) { return Number.isSafeInteger(x) && x >= 0; }
function rvOne(E, r) {
  if(!Array.isArray(r) || r.length !== 6 || typeof r[0] !== 'string' || !rvIsInt(r[1]) || !rvIsInt(r[4]) || !rvIsInt(r[5]) || !(r[2] >= 0 && r[2] <= 3) || !(r[3] >= 0 && r[3] <= 3) || r[1] < E.t) return false;
  let i = E.idx.get(r[0]); if(i === undefined) { i = E.k.length; E.idx.set(r[0], i); E.k.push(r[0]); }
  E.body += rvNum(i, 33) + rvNum(r[1] - E.t, 80) + rvNum(r[4] * 16 + r[2] * 4 + r[3], 33) + rvNum(r[5], 80);
  E.t = r[1]; E.n++; E.last = r;
  return true;
}
// Encode l'historique ; null si une entrée n'a pas la forme prévue (on garde alors le JSON)
function rvEncode(log) {
  const E = { idx: new Map(), k: [], body: '', t: 0, n: 0, last: null };
  for(const r of log) if(!rvOne(E, r)) return null;
  return E;
}
function rvText(E) { return JSON.stringify({ v: 1, n: E.n, t: E.t, b: E.body.length, k: E.k }) + '\n' + E.body; }
function rvDecode(txt) {
  const cut = txt.indexOf('\n'); if(cut < 0) throw new Error('en-tête absent');
  const H = JSON.parse(txt.slice(0, cut)), out = [], f = [0, 0, 0, 0]; if(txt.length - cut - 1 !== H.b) throw new Error('texte tronqué'); let t = 0, j = -1, side = 1;
  const push = () => { t += f[1]; if(H.k[f[0]] === undefined) throw new Error('clé inconnue'); out.push([H.k[f[0]], t, (f[2] >> 2) & 3, f[2] & 3, Math.floor(f[2] / 16), f[3]]); };
  for(let i = cut + 1; i < txt.length; i++) {
    const c = txt.charCodeAt(i), s = c < 80 ? 0 : 1;
    if(s !== side) { side = s; if(++j === 4) { push(); j = 0; } f[j] = 0; }
    f[j] = f[j] * 47 + c - (s ? 80 : 33);
  }
  if(j === 3) push(); else if(j !== -1) throw new Error('fin tronquée');
  if(H.v !== 1 || out.length !== H.n || t !== H.t) throw new Error(`contrôle : ${out.length} révisions sur ${H.n}`);
  return out;
}
function rvSame(a, b) { return a.length === b.length && a.every((r, i) => r.length === b[i].length && r.every((x, j) => x === b[i][j])); }
// Réunit deux historiques sans doublon, dans l'ordre du temps
function rvMerge(a, b) {
  const seen = new Set(a.map(r => r[0] + '|' + r[1])), add = b.filter(r => Array.isArray(r) && !seen.has(r[0] + '|' + r[1]));
  return add.length ? a.concat(add).sort((x, y) => x[1] - y[1]) : a;
}
function srsRevlogLoad() {
  if(_rvCache) return _rvCache;
  let log = null; _rvEnc = null;
  const z = localStorage.getItem(RV_KEY_Z), old = localStorage.getItem(RV_KEY);
  if(z) try { log = rvDecode(z); } catch(e) {
    // jamais d'écrasement : le texte abîmé est mis de côté avant qu'une nouvelle révision ne le remplace
    console.error('[Aprende] historique illisible', e);
    try { if(!localStorage.getItem(RV_BAD)) localStorage.setItem(RV_BAD, z); localStorage.removeItem(RV_KEY_Z); } catch(e2) {}
  }
  if(old) try { const j = JSON.parse(old); if(Array.isArray(j)) log = log ? rvMerge(log, j) : j; } catch(e) { console.error('[Aprende] ancien historique illisible', e); try { if(!localStorage.getItem(RV_BAD)) localStorage.setItem(RV_BAD, old); } catch(e2) {} }
  return (_rvCache = log || []);
}
function srsRevlogSave(log) {
  _rvCache = log;
  try {
    if(typeof SYNC_LOCAL_MODE !== 'undefined' && !SYNC_LOCAL_MODE) { localStorage.setItem(RV_KEY, JSON.stringify(log)); if(localStorage.getItem(RV_KEY_Z)) localStorage.removeItem(RV_KEY_Z); return; }
    let E = _rvEnc; _rvEnc = null;
    if(E && log.length >= E.n && (!E.n || log[E.n - 1] === E.last)) { for(let i = E.n; i < log.length && E; i++) if(!rvOne(E, log[i])) E = null; }   // cas courant : une révision de plus
    else E = null;
    if(!E) {
      const sorted = log.every((r, i) => !i || r[1] >= log[i - 1][1]) ? log : log.slice().sort((a, b) => a[1] - b[1]);   // horloge reculée
      E = rvEncode(sorted);
      if(E && !rvSame(rvDecode(rvText(E)), sorted)) E = null;       // relecture complète avant de remplacer quoi que ce soit
      if(E && sorted !== log) E.last = null;                        // ordre différent en mémoire : on réencodera tout la fois suivante
    }
    if(!E) { localStorage.setItem(RV_KEY, JSON.stringify(log)); localStorage.removeItem(RV_KEY_Z); return; }
    localStorage.setItem(RV_KEY_Z, rvText(E));
    if(localStorage.getItem(RV_KEY) !== null) localStorage.removeItem(RV_KEY);
    _rvEnc = E;
  } catch(e) { _rvEnc = null; storeFail(e); }
}
function srsRevlogInvalidateCache() { _rvCache = null; _rvEnc = null; }

// ── Place utilisée ──
const STORE_MAX = 2.5e6;   // caractères, limite de Safari
function storeUsed() { let n = 0; try { for(let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += k.length + (localStorage.getItem(k) || '').length; } } catch(e) {} return n; }
function storePct() { return Math.round(100 * storeUsed() / STORE_MAX); }
let _storeWarned = 0;
function storeFail(e) {
  console.error('[Aprende] enregistrement impossible', e);
  if(Date.now() - _storeWarned < 60000) return; _storeWarned = Date.now();
  try { showToast('⚠️ Enregistrement impossible : le stockage est plein. Exporte ta progression dans Réglages, puis dis-le à Claude.', 'wrong-toast', 9000); } catch(e2) {}
}
// Au démarrage, en mode local : range l'historique et les cartes dans leur format compact et demande au navigateur de garder les données
function storeBoot() {
  if(typeof SYNC_LOCAL_MODE !== 'undefined' && !SYNC_LOCAL_MODE) return;
  if(localStorage.getItem(RV_KEY) !== null) srsRevlogSave(srsRevlogLoad());
  Z_KEYS.forEach(k => { const t = localStorage.getItem(k); if(t !== null && t.length >= Z_MIN && zStore.raw(k) !== null) localStorage.setItem(k, t); });   // première fois : compresse (js/store-z.js)
  if(_zLost) setTimeout(storeLostModal, 1200);
  try { if(navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch(e) {}
  if(storePct() >= 80) setTimeout(() => { try { showToast(`⚠️ Stockage rempli à ${storePct()} % : parles-en à Claude avant qu'il soit plein.`, 'wrong-toast', 7000); } catch(e) {} }, 4000);
}
// Données illisibles au démarrage : fenêtre qui reste affichée (un toast passerait inaperçu)
function storeLostModal() {
  showGenericModal('store-modal', `<div class="gh"><div class="lz-top"><b>⚠️ Progression illisible</b></div>
    <p class="gh-p">Une partie de ta progression n'a pas pu être lue. Rien n'a été effacé : elle est mise de côté sur cet appareil.</p>
    <p class="gh-p">Restaure ta dernière sauvegarde avant de réviser, ou parles-en à Claude.</p>
    ${ghConf() ? '<button type="button" class="gbtn" onclick="closeModal(\'store-modal\'); ghOpenRestore()">Voir mes sauvegardes GitHub</button>' : ''}
    <button type="button" class="gbtn ghost" onclick="closeModal('store-modal'); document.getElementById('import-file-input').click()">Restaurer un fichier</button>
    <button type="button" class="gbtn ghost" onclick="closeModal('store-modal')">Plus tard</button></div>`);
}
