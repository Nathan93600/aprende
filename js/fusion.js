// ¡Aprende! — js/fusion.js : Fusion de la progression entre appareils (iPhone, ordinateur…)
// ═══════════════════════════════════════════════
// Chaque appareil écrit dans son propre dossier du dépôt privé, un petit fichier par jour : fusion/iphone-a3f2/2026-12/27.json
// Il y met ce qu'il a fait depuis son dernier envoi, et il lit les fichiers des autres. Personne n'écrit chez les autres : rien ne peut être écrasé.
// Relire deux fois le même fichier ne change rien : chaque règle ci-dessous donne le même résultat, dans n'importe quel ordre.
//   · Historique : réunion des révisions (clé + horodatage). Une révision annulée est retirée partout.
//   · Cartes : l'état qui connaît toutes les révisions gagne. Si chaque appareil a révisé la carte de son côté, on part de l'état
//     le plus ancien et on rejoue les révisions de l'autre (FSRS est déterministe : les deux appareils arrivent au même résultat).
//   · XP, minutes, étapes : un compteur par appareil ; le total est la somme.
//   · Réglages : le dernier changement gagne. Parcours, badges, histoires : réunion. Mots en attente et rapports : réunion, sauf ceux supprimés.
//   · Héros : l'état qui a déjà compté le plus d'XP ; rpgSync() y ajoute ensuite l'XP et les révisions de l'autre.
// Envoi, clé et sauvegardes complètes : js/gh-backup.js
// ═══════════════════════════════════════════════
const FU_KEY = 'fusion', FU_DIR = 'fusion', FU_V = 1, FU_WIN = 45, FU_XP = ['es_xp', 'ln_xp', 'en_xp', 'xp'];
const FU_PULL = 4 * 60e3, FU_PUSH = 2 * 60e3, FU_RETRY = 5 * 60e3;
const FU_SETS = ['badges_earned', 'stories_done', 'mastered', 'es_mastered', 'ln_mastered', 'en_mastered'];
const FU_STORES = {   // paquets de cartes ; log : leurs révisions sont dans l'historique
  srs_data:    { log: true, load: () => srsLoad(), save: d => srsSave(d), drop: () => srsInvalidateCache() },
  extra_srs:   { log: true, load: () => xcLoad(), save: d => xcSave(d), drop: () => xcInvalidateCache() },
  conj_srs:    { log: true, load: () => conjLoad(), save: d => conjSave(d), drop: () => conjInvalidateCache() },
  gram_srs:    { log: true, load: () => gramLoad(), save: d => gramSave(d), drop: () => gramInvalidateCache() },
  pron_srs:    { load: () => pronLoad(), save: d => pronSave(d), drop: () => {} },
  grammar_srs: { load: () => grammarSrsLoad(), save: d => grammarSrsSave(d), drop: () => {} },
};

// ── État de la fusion sur cet appareil ──
// id · first (pas encore réuni) · off (en pause) · pull, push (dates) · seen { chemin: sha } · out { day, sig, sha, mark } · cnt { appareil: { compteur: n } }
// base, reg { réglage: valeur / date } · ids, del (mots et rapports) · undo [[clé, horodatage, quand, à moi]] · ext [horodatages reçus] · rh, rt (héros) · devs
function fuLoad() { let F = crsJ(FU_KEY, null); if(!(F && typeof F === 'object' && F.id)) fuSave(F = { id: ghDevice() + '-' + Math.random().toString(36).slice(2, 6).padEnd(4, '0'), first: true }); return F; }
function fuSave(F) { try { localStorage.setItem(FU_KEY, JSON.stringify(F)); } catch(e) { storeFail(e); } }
function fuReset(off) { const F = fuLoad(); fuSave({ id: F.id, first: true, ...(off ? { off: true } : {}) }); }
function fuOn() { return !!ghConf() && !fuLoad().off; }
function fuHash(s) { let a = 2166136261, b = 5381; for(let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) + c | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); }
function fuDays(n) { return Array.from({ length: n }, (_, i) => dayKeyOf(dayAdd(dayStart(), -i))); }
function fuName(dev) { return { iphone: 'iPhone', ipad: 'iPad', android: 'téléphone' }[String(dev).split('-')[0]] || 'ordinateur'; }

// ── Ce que contient l'appareil, sous une forme qui se fusionne ──
function fuCounters() {
  const o = {}, L = dgGet().langSessions || {}, c1 = c1Log();
  FU_XP.forEach(k => { o[k] = parseInt(localStorage.getItem(k) || '0', 10) || 0; });
  fuDays(7).forEach(d => { for(const l in L[d] || {}) o[`dg:${d}:${l}`] = L[d][l]; });
  fuDays(14).forEach(d => { if(c1[d] && c1[d].unit) o['c1:' + d] = c1[d].unit; });
  return o;
}
function fuCountersSet(T) {
  // un total ne redescend jamais
  FU_XP.forEach(k => { if(T[k] > (parseInt(localStorage.getItem(k) || '0', 10) || 0)) localStorage.setItem(k, String(T[k])); });
  if(typeof state === 'object' && state) state.xp = Math.max(state.xp || 0, T.xp || 0);
  const dg = dgGet(), c1 = c1Log(), days = fuDays(14); let a = 0, b = 0; dg.sessions = dg.sessions || {}; dg.langSessions = dg.langSessions || {};
  for(const k in T) {
    const [t, d, l] = k.split(':'); if(!days.includes(d)) continue;
    if(t === 'dg') { const S = dg.langSessions[d] = dg.langSessions[d] || {}; if((S[l] || 0) < T[k]) { S[l] = T[k]; dg.sessions[d] = Math.max(dg.sessions[d] || 0, Object.values(S).reduce((x, y) => x + y, 0)); a++; } }
    if(t === 'c1' && ((c1[d] || {}).unit || 0) < T[k]) { c1[d] = { ...c1[d], unit: T[k] }; b++; }
  }
  if(a) dgSave(dg); if(b) crsSetJ('c1_log', c1);
}
const FU_RAW = ['srs_new_per_day', 'srs_smooth_cap', 'conj_per_day', 'gram_per_day', 'conj_ustedes', 'conj_stage', 'xc_prod_per_day', 'xc_ecoute_per_day', 'mix_minutes', 'genere_sent']
  .concat(['es', 'en', 'ln'].flatMap(l => ['srs_new_per_day_' + l, 'xc_prod_per_day_' + l, 'xc_ecoute_per_day_' + l]));
function fuRegs() {
  const o = {}, L = c1Log();
  FU_RAW.forEach(k => { const v = localStorage.getItem(k); if(v !== null) o[k] = v; });
  ['es', 'en', 'ln'].forEach(l => { o['catchup:' + l] = srsCatchupState(l) === 'off' ? 'off' : 'auto'; });   // seul l'arrêt à la main compte, le reste se recalcule
  o['dg:target'] = dgGet().target;
  fuDays(14).forEach(d => { for(const f in L[d] || {}) if(f !== 'unit') o[`c1:${d}:${f}`] = !!L[d][f]; });
  return o;
}
function fuRegSet(k, v) {
  if(FU_RAW.includes(k)) return localStorage.setItem(k, String(v));
  const [t, a, f] = k.split(':');
  if(t === 'catchup' && (v === 'off') !== (srsCatchupState(a) === 'off')) localStorage.setItem('srs_catchup_' + a, v === 'off' ? 'off' : '0');
  if(k === 'dg:target') { const dg = dgGet(); dg.target = v; dgSave(dg); }
  if(t === 'c1' && f) { const L = c1Log(); L[a] = { ...L[a], [f]: v }; crsSetJ('c1_log', L); }
}
const fuPwId = x => `${x.l}|${x.w}|${x.t}`, fuOrId = r => String(r.t || r.d + '|' + r.theme);

// Repère ce qui a changé ici depuis le dernier passage (réglages, suppressions, héros, compteurs)
function fuScan(F) {
  const now = Date.now(), R = fuRegs(), first = !F.base;
  F.base = F.base || {}; F.reg = F.reg || {}; F.del = F.del || { pw: [], or: [] };
  for(const k in R) if(R[k] !== F.base[k]) { F.base[k] = R[k]; F.reg[k] = first ? 0 : now; }
  for(const k in F.base) if(!(k in R)) { delete F.base[k]; delete F.reg[k]; }
  const ids = { pw: pwLoad().map(fuPwId), or: orLoad().map(fuOrId) };
  if(F.ids) for(const k in ids) { const s = new Set(ids[k]); F.ids[k].forEach(id => { if(!s.has(id) && !F.del[k].includes(id)) F.del[k].push(id); }); F.del[k] = F.del[k].filter(id => !s.has(id)).slice(-300); }
  F.ids = ids;
  const n = (localStorage.getItem('crs_added') || '').length; if(!F.ca || F.ca.n !== n) F.ca = { n, at: now };
  const h = fuHash(localStorage.getItem('rpg') || ''); if(F.rh !== h) { F.rt = F.rh ? now : 0; F.rh = h; }
  if(F.cnt) fuCount(F);
  return F;
}
// Part de cet appareil dans chaque compteur : le total affiché moins ce qui vient des autres
function fuCount(F) {
  const V = fuCounters(), me = {}, keep = new Set(Object.keys(V).concat(...Object.values(F.cnt).map(Object.keys)).filter(k => FU_XP.includes(k) || fuDays(14).includes(k.split(':')[1])));
  for(const d in F.cnt) for(const k in F.cnt[d]) if(!keep.has(k)) delete F.cnt[d][k];
  for(const k in V) { let o = 0; for(const d in F.cnt) if(d !== F.id) o += F.cnt[d][k] || 0; me[k] = Math.max(0, V[k] - o); }
  F.cnt[F.id] = me;
}

// ── Le fichier du jour ──
function fuBuild(F) {
  const now = Date.now(), day = dayKeyOf(), mark = F.out && F.out.day === day ? F.out.mark : F.push ? F.push - 36e5 : ghState().at ? Math.min(dayAdd(dayStart(), -1), ghState().at - 36e5) : dayAdd(dayStart(), -7);   // premier fichier : depuis la dernière sauvegarde complète
  const since = dayAdd(dayStart(), -FU_WIN), ext = new Set(F.ext || []), log = srsRevlogLoad(), keys = new Set(), srs = {}, h = {}; let n = 0;
  for(const r of log) if(r[1] >= mark && !ext.has(r[1])) { keys.add(r[0]); n++; }
  const undo = (F.undo || []).filter(u => u[3] && u[2] >= mark).map(u => [u[0], u[1]]); undo.forEach(u => keys.add(u[0]));
  for(const s in FU_STORES) {
    const S = FU_STORES[s], d = S.load(), o = {};
    for(const k in d) { const c = d[k]; if(c && ((S.log && keys.has(k)) || c.lm >= mark || (!S.log && c.lr >= mark))) { o[k] = c; if(S.log) keys.add(k); } }
    if(Object.keys(o).length) srs[s] = o;
  }
  for(const r of log) if(r[1] >= since && keys.has(r[0])) (h[r[0]] = h[r[0]] || []).push(r.slice(1));
  const D = { srs, h, undo, or: orLoad().filter(r => (r.t || 0) >= mark), lt: ltLoad().filter(t => t.d >= mark), etat: fuEtat(F, mark) };
  return { D: { app: 'aprende', v: FU_V, dev: F.id, day, at: now, since, n, ...D }, mark, sig: fuHash(JSON.stringify(D)) };
}
function fuEtat(F, mark) {
  const sets = {}, stars = {}, max = {}, reg = {};
  FU_SETS.forEach(k => { const a = crsJ(k, []); if(Array.isArray(a) && a.length) sets[k] = a; });
  for(let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if(/^ct_stars/.test(k)) stars[k] = crsJ(k, {}); if(/^(native_best_|tri_days_count$|tri_streak_best$|badge_dg_count$)/.test(k)) max[k] = parseInt(localStorage.getItem(k), 10) || 0; }
  for(const k in F.base) reg[k] = [F.base[k], F.reg[k] || 0];
  return { cnt: F.cnt, reg, sets, stars, max, perfect: !!crsJ('badge_perfect', false), tri: [crsJ('tri_last_day', ''), crsJ('tri_streak', 0)], prog: crsJ('crs_prog', {}), aura: crsJ('aura_map', {}),
    pw: pwLoad(), del: F.del, rpg: crsJ('rpg', null), rt: F.rt || 0, ...(F.ca.at >= mark ? { added: crsJ('crs_added', {}) } : {}) };
}
// Une sauvegarde complète, vue comme un fichier de fusion (première réunion d'un appareil)
function fuFromBackup(b, dev) {
  const h = {}, srs = {}, reg = {}, put = (k, v) => { if(v !== undefined && v !== null) reg[k] = [String(v), 0]; };
  (b.srs_revlog || []).forEach(r => { if(Array.isArray(r)) (h[r[0]] = h[r[0]] || []).push(r.slice(1)); });
  for(const s in FU_STORES) if(b[s] && typeof b[s] === 'object') srs[s] = b[s];
  ['srs_new_per_day', 'conj_per_day', 'gram_per_day', 'conj_ustedes', 'xc_prod_per_day', 'xc_ecoute_per_day'].forEach(k => put(k, b[k]));
  Object.entries(b.srs_new_per_day_by_lang || {}).forEach(([l, v]) => put('srs_new_per_day_' + l, v));
  Object.entries(b.xc_per_day_by_lang || {}).forEach(([l, o]) => ['prod', 'ecoute'].forEach(k => put(`xc_${k}_per_day_${l}`, o[k])));
  if(b.conj_stage && Object.keys(b.conj_stage).length) reg.conj_stage = [JSON.stringify(b.conj_stage), 0];
  const cnt = b.fusion && b.fusion.cnt, sets = {}; FU_SETS.forEach(k => { if(Array.isArray(b[k])) sets[k] = b[k]; });
  return { dev, at: Date.parse(b.exported_at) || 0, since: 0, srs, h, undo: [], or: b.oral_reports || [], lt: b.level_tests || [],
    etat: { cnt, xp: cnt ? null : { es_xp: b.es_xp, ln_xp: b.ln_xp, en_xp: b.en_xp }, reg, sets, stars: b.ct_stars ? { ct_stars: b.ct_stars } : {}, max: {}, prog: b.crs_prog || {}, aura: b.aura_map || {}, c1: b.c1_log, pw: b.pending_words || [], rpg: b.rpg, rt: 0, added: b.crs_added } };
}

// ── Fusion d'une carte ──
function fuReplay(base, evs, key) {
  let c = { ...base };
  evs.slice().sort((a, b) => a[0] - b[0]).forEach(e => { c = srsNextState(c, e[1], key, Math.max(e[0], c.lr || 0)); });
  return c;
}
// L, R : les deux états · lh, rh : les révisions connues de chacun ([horodatage, note…]) · dead : révisions annulées. Renvoie L lui-même si rien ne change.
function fuCard(key, L, lh, R, rh, since, dead, fresh) {
  const ok = e => !dead.has(key + '|' + e[0]), l = lh.filter(e => e[0] >= since), r = rh.filter(e => e[0] >= since), lo = l.filter(ok), ro = r.filter(ok);
  const lb = lo.length < l.length, rb = ro.length < r.length, lt = new Set(lo.map(e => e[0])), rt = new Set(ro.map(e => e[0]));
  const xl = lo.filter(e => !rt.has(e[0])), xr = ro.filter(e => !lt.has(e[0]));
  if(!R) return L && lb ? (xl.length || lh.some(e => e[0] < since) ? fuReplay(fresh(), lo, key) : null) : L;   // l'autre a annulé la toute première révision de la carte
  let W;
  if(!L) W = R;
  else if(!L.reps && !R.reps) return (R.pri && !L.pri) || R.due < L.due ? { ...L, due: Math.min(L.due, R.due), ...(R.pri ? { pri: 1 } : {}) } : L;   // jamais vue : même place dans la file des nouvelles
  else if(lb !== rb) W = lb ? fuReplay(R, xl, key) : fuReplay(L, xr, key);                      // un des deux états contient une révision annulée : on part de l'autre
  else if(!xl.length && !xr.length) {                                                          // mêmes révisions : le plus à jour, sinon le dernier retouché (carte avancée par une leçon)
    const d = (R.lr || 0) - (L.lr || 0); W = Math.abs(d) > 2000 ? (d > 0 ? R : L) : (R.lm || 0) !== (L.lm || 0) ? ((R.lm || 0) > (L.lm || 0) ? R : L) : (R.reps || 0) > (L.reps || 0) ? R : L;
  }
  else if(!xl.length) W = R;
  else if(!xr.length) W = L;
  else {
    const end = a => Math.max(...a.map(e => e[0])), P = (R.pz || 0) > (L.pz || 0) ? R : L, Q = P === R ? L : R;
    if(P.pzOn && P.pz > (Q.pz || 0) && P.lr >= (Q.lr || 0)) W = P;                              // la carte vient d'être mise en pause : la pause tient
    else W = end(xl) <= end(xr) ? fuReplay(L, xr, key) : fuReplay(R, xl, key);
  }
  if(W === L) return L;
  if(L && R) { W = { ...W }; if(L.p || R.p) W.p = Math.max(L.p || 0, R.p || 0); if(L.word) W.word = L.word; if(L.fr) W.fr = L.fr; }
  return W;
}

// ── Appliquer ce qui vient des autres ──
// views : un élément par appareil { dev, since, srs, h, undo, or, lt, etat }. Tout est calculé d'abord, puis contrôlé, puis enregistré d'un coup.
function fuApply(views) {
  for(const s in FU_STORES) FU_STORES[s].drop(); srsRevlogInvalidateCache();                    // un autre onglet a pu écrire
  const F = fuScan(fuLoad()), first = !!F.first, log = srsRevlogLoad(), keys = new Set(), known = new Map(), dead = new Set((F.undo || []).map(u => u[0] + '|' + u[1]));
  views.forEach(V => { (V.undo || []).forEach(u => dead.add(u[0] + '|' + u[1])); for(const k in V.h) keys.add(k); for(const s in V.srs) if(FU_STORES[s]) for(const k in V.srs[s]) keys.add(k); (V.undo || []).forEach(u => keys.add(u[0])); });
  for(const r of log) if(keys.has(r[0])) { if(!known.has(r[0])) known.set(r[0], []); known.get(r[0]).push(r.slice(1)); }
  const good = e => Array.isArray(e) && e.length === 5 && rvIsInt(e[0]) && e[0] > 0 && e[0] < Date.now() + 2 * 864e5 && [0, 1, 2, 3].includes(e[1]) && [0, 1, 2, 3].includes(e[2]) && rvIsInt(e[3]) && rvIsInt(e[4]);
  const data = {}, changed = new Set(), touched = new Set(), add = [], from = {}, ext = []; let lost = 0;
  for(const s in FU_STORES) data[s] = { ...FU_STORES[s].load() };
  for(const V of views) {
    const gone = new Set((V.undo || []).map(u => u[0]));
    for(const s in FU_STORES) {
      const S = FU_STORES[s], d = data[s], R = (V.srs || {})[s] || {}, ks = new Set(Object.keys(R)); if(S.log) gone.forEach(k => { if(fuStoreOf(k) === s) ks.add(k); });
      ks.forEach(k => {
        const c = R[k]; if(c && (typeof c !== 'object' || !Number.isFinite(c.due))) return; if(!c && !gone.has(k)) return;
        if(!d[k] && !c.reps && !c.pri) return;                                                  // carte jamais vue et absente d'ici : l'appli la créera si elle existe
        const lh = known.get(k) || [], rh = ((V.h || {})[k] || []).filter(good);
        const W = S.log ? fuCard(k, d[k], lh, c, rh, V.since || 0, dead, () => { const D = srsDeckOf(k); return D ? D.rec(k) : { ef: 2.5, interval: 0, reps: 0, due: Date.now(), lang: k.split(':')[0], st: 'new' }; })
          : !d[k] || (c.lr || 0) > (d[k].lr || 0) ? c : d[k];
        if(S.log && !rh.some(e => dead.has(k + '|' + e[0]))) known.set(k, lh.filter(e => !dead.has(k + '|' + e[0])));   // l'état gardé ne contient plus de révision annulée
        if(W !== d[k]) { if(d[k] && d[k].reps && !(W && W.reps)) lost++; changed.add(k); touched.add(s); if(W) d[k] = W; else delete d[k]; }
      });
    }
    for(const k in V.h || {}) {
      if(!known.has(k)) known.set(k, []); const l = known.get(k), have = new Set(l.map(e => e[0]));
      V.h[k].forEach(e => { if(!good(e) || have.has(e[0]) || dead.has(k + '|' + e[0])) return; have.add(e[0]); l.push(e); add.push([k, ...e]); if(V.dev !== F.id) { ext.push(e[0]); from[V.dev] = (from[V.dev] || 0) + 1; } });
    }
  }
  const keep = dead.size ? log.filter(r => !dead.has(r[0] + '|' + r[1])) : log, out = add.length ? rvMerge(keep, add) : keep, cut = log.length - keep.length;
  // contrôle : rien ne doit avoir disparu, sauf les révisions annulées
  const seen = d => Object.values(d).filter(c => c && c.reps > 0).length;
  if(out.length !== keep.length + add.length || lost > cut) throw { txt: 'Fusion arrêtée : le résultat ne contient pas tout. Rien n\'a été changé ici.' };
  for(const s in FU_STORES) if(seen(data[s]) + cut < seen(FU_STORES[s].load())) throw { txt: 'Fusion arrêtée : des cartes manqueraient. Rien n\'a été changé ici.' };

  touched.forEach(s => FU_STORES[s].save(data[s]));
  if(out !== log) { srsRevlogInvalidateCache(); srsRevlogSave(out); }
  F.ext = (F.ext || []).concat(ext).filter(t => t > Date.now() - 10 * 864e5);
  const mine = new Set((F.undo || []).map(u => u[0] + '|' + u[1])), t10 = Date.now() - 10 * 864e5;
  F.undo = (F.undo || []).concat(views.flatMap(V => (V.undo || []).filter(u => !mine.has(u[0] + '|' + u[1])).map(u => [u[0], u[1], Date.now(), 0]))).filter(u => u[2] > t10).slice(-400);

  fuApplyState(F, views, first);
  F.first = false; fuSave(F);
  if(rpg && !srsState.simMode) rpgSync(true);
  fuRefresh(changed);
  return { from, n: Object.values(from).reduce((a, b) => a + b, 0), cut, changed: changed.size };
}
function fuStoreOf(k) { const D = srsDeckOf(k); return !D ? 'srs_data' : D.flag === 'conj' ? 'conj_srs' : D.flag === 'gram' ? 'gram_srs' : 'extra_srs'; }

function fuApplyState(F, views, first) {
  const E = views.map(V => ({ ...V.etat, dev: V.dev })).filter(e => e.reg);
  // Compteurs. Première réunion : ce qui est déjà ici peut venir d'une copie de l'autre appareil, on ne le compte pas deux fois.
  E.forEach(e => { if(e.xp) for(const k in e.xp) if((e.xp[k] || 0) > (parseInt(localStorage.getItem(k) || '0', 10) || 0)) localStorage.setItem(k, String(e.xp[k])); });
  const T = {}; E.forEach(e => { for(const d in e.cnt || {}) { T[d] = T[d] || {}; for(const k in e.cnt[d]) if(Number.isFinite(e.cnt[d][k])) T[d][k] = Math.max(T[d][k] || 0, e.cnt[d][k]); } });
  const V = fuCounters();
  if(!F.cnt) {
    const me = T[F.id] || {}; F.cnt = {};
    for(const k in V) { let o = 0; for(const d in T) if(d !== F.id) o += T[d][k] || 0; me[k] = Math.max(me[k] || 0, V[k] - o, 0); }
    F.cnt[F.id] = me;
  } else fuCount(F);
  for(const d in T) if(d !== F.id) { const c = F.cnt[d] = F.cnt[d] || {}; for(const k in T[d]) c[k] = Math.max(c[k] || 0, T[d][k]); }
  const tot = {}; for(const d in F.cnt) for(const k in F.cnt[d]) tot[k] = (tot[k] || 0) + F.cnt[d][k];
  fuCountersSet(tot);
  // Réglages : le dernier changement gagne ; à la première réunion, ceux de l'autre appareil
  E.forEach(e => { for(const k in e.reg) {
    const [v, t] = e.reg[k], mine = F.reg[k] || 0; if(v === null || v === undefined || (t <= mine && !(first && t === mine))) continue;
    if(v !== F.base[k]) fuRegSet(k, v); F.base[k] = v; F.reg[k] = t;
  } });
  E.forEach(e => { if(e.c1) { const L = c1Log(); for(const d in e.c1) { const a = L[d] = { ...L[d] }, b = e.c1[d]; for(const f in b) a[f] = f === 'unit' ? Math.max(a.unit || 0, b.unit || 0) : a[f] || b[f]; } crsSetJ('c1_log', L); } });
  if(first) { const N = fuRegs(); for(const k in N) if(N[k] !== F.base[k]) { F.base[k] = N[k]; F.reg[k] = F.reg[k] || 0; } }   // rien de tout cela n'est un changement fait ici
  // Réunions et maximums
  E.forEach(e => {
    for(const k in e.sets) if(FU_SETS.includes(k)) { const a = crsJ(k, []), n = a.length; e.sets[k].forEach(x => { if(!a.includes(x)) a.push(x); }); if(a.length > n) crsSetJ(k, a); }
    for(const k in e.stars) if(/^ct_stars/.test(k)) { const a = crsJ(k, {}); let n = 0; for(const x in e.stars[k]) if((e.stars[k][x] || 0) > (a[x] || 0)) { a[x] = e.stars[k][x]; n++; } if(n) crsSetJ(k, a); }
    for(const k in e.max) if(/^(native_best_|tri_|badge_)/.test(k) && e.max[k] > (parseInt(localStorage.getItem(k), 10) || 0)) localStorage.setItem(k, String(e.max[k]));
    if(e.perfect && !crsJ('badge_perfect', false)) crsSetJ('badge_perfect', true);
    if(e.tri && e.tri[0] && (e.tri[0] > crsJ('tri_last_day', '') || (e.tri[0] === crsJ('tri_last_day', '') && e.tri[1] > crsJ('tri_streak', 0)))) { crsSetJ('tri_last_day', e.tri[0]); crsSetJ('tri_streak', e.tri[1]); }
    const P = crsJ('crs_prog', {}); let n = 0; for(const l in e.prog) for(const u in e.prog[l]) if((e.prog[l][u] || 0) > ((P[l] || {})[u] || 0)) { (P[l] = P[l] || {})[u] = e.prog[l][u]; n++; } if(n) crsSetJ('crs_prog', P);
    const A = crsJ('aura_map', {}); n = 0; for(const k in e.aura) if(!(k in A)) { A[k] = e.aura[k]; n++; } if(n) crsSetJ('aura_map', A);
    if(e.added) { const M = crsJ('crs_added', {}); n = 0; for(const l in e.added) { const a = M[l] = M[l] || [], s = new Set(a.map(w => w[0])); e.added[l].forEach(w => { if(Array.isArray(w) && w[0] && !s.has(w[0])) { s.add(w[0]); a.push(w); n++; } }); } if(n) crsSetJ('crs_added', M); }
  });
  // Mots en attente et rapports : réunis, sauf ceux supprimés sur un des appareils
  E.forEach(e => ['pw', 'or'].forEach(k => ((e.del || {})[k] || []).forEach(id => { if(!F.del[k].includes(id)) F.del[k].push(id); })));
  const join = (mine, lists, id, k) => { const m = new Map(), no = new Set(k ? F.del[k] : []); [mine, ...lists].forEach(L => (L || []).forEach(x => { if(x && typeof x === 'object' && !m.has(id(x)) && !no.has(id(x))) m.set(id(x), x); })); return [...m.values()]; };
  const pw = join(pwLoad(), E.map(e => e.pw), fuPwId, 'pw').filter(x => typeof x.w === 'string').sort((a, b) => (a.t || 0) - (b.t || 0)); if(JSON.stringify(pw) !== JSON.stringify(pwLoad())) pwSave(pw);
  try { pwClean(); } catch(e) {}
  const or = join(orLoad(), views.map(v => v.or), fuOrId, 'or').sort((a, b) => (a.t || 0) - (b.t || 0)); if(or.length !== orLoad().length || or.some((r, i) => fuOrId(r) !== fuOrId(orLoad()[i]))) orSave(or);
  const lt = join(ltLoad(), views.map(v => v.lt), t => String(t.d)).sort((a, b) => a.d - b.d); if(lt.length !== ltLoad().length) ltSave(lt);
  F.ids = { pw: pwLoad().map(fuPwId), or: orLoad().map(fuOrId) };
  E.forEach(e => fuHero(F, e));
}

// ── Héros ──
function fuStreak(a, b) {   // deux séries : la plus récente, prolongée par l'autre si elles se touchent
  if(!b.streakDay) return a; if(!a.streakDay) return b;
  const [x, y] = a.streakDay >= b.streakDay ? [a, b] : [b, a], gap = Math.round((new Date(x.streakDay) - new Date(y.streakDay)) / 864e5);
  if(!gap) return x.streak >= y.streak ? x : y;
  return y.streak > 0 && gap <= x.streak ? { streak: Math.max(x.streak, y.streak + gap), streakDay: x.streakDay } : x;
}
function fuHero(F, e) {
  const R = e.rpg; if(!R || !R.lvl || !R.seen || !rpg) return;
  const sum = r => ['es', 'ln', 'en'].reduce((s, l) => s + ((r.seen || {})[l] || 0), 0), a = sum(rpg), b = sum(R);
  const take = b > a || (b === a && e.rt > (F.rt || 0)), O = take ? rpg : R;
  if(take) { rpg = JSON.parse(JSON.stringify(R)); F.rt = e.rt; F.rh = fuHash(JSON.stringify(R)); }
  const st = fuStreak(rpg, O); rpg.streak = st.streak; rpg.streakDay = st.streakDay; rpg.best = Math.max(rpg.best || 0, O.best || 0, rpg.streak || 0);
  if(rpg.day === O.day) {   // même journée : leçons des deux côtés ; les quêtes de révision se recomptent seules dans rpgSync()
    const A = rpg.dayLessonsLang = rpg.dayLessonsLang || { es: 0, ln: 0, en: 0 }; for(const l in O.dayLessonsLang || {}) A[l] = Math.max(A[l] || 0, O.dayLessonsLang[l] || 0);
    rpg.dayLessons = Math.max(rpg.dayLessons || 0, O.dayLessons || 0); rpg.dayXP = Math.max(rpg.dayXP || 0, O.dayXP || 0);
    if((O.claimed || []).includes('trilingue') && !rpg.claimed.includes('trilingue')) { rpg.claimed.push('trilingue'); rpgAddGold(20); rpgGainRaw(25, true); }   // déjà comptée dans tri_days_count
  }
  crsSetJ('rpg', rpg);
}

// ── Écran ──
function fuRefresh(changed) {
  const run = f => { try { f(); } catch(e) { console.warn('[Aprende] fusion, affichage', e); } }, id = (document.querySelector('.screen.active') || {}).id;
  srsState.undo = srsState.undo.filter(u => !changed.has(u.key));
  run(crsMergeAdded); run(pwBadge); run(updateSRSDueBadges); run(crsRefreshBars); run(dgRenderWidget);
  if(id === 'lang-select') run(renderHub); if(id === 'screen-hero') run(renderHero); if(id === 'screen-shop') run(renderShop); if(id === 'screen-path') run(() => { renderPath(currentLang); c1Render(); });
  if(id === 'screen-srs') { const i = document.getElementById('conj-inp'), c = srsState.currentCard; if(!srsState.revealed && !(i && i.value.trim()) && (!c || changed.has(c.key))) run(srsRefresh); }
  run(() => dkPaint(true));
}

// ── Lire et écrire les fichiers ──
async function fuPack(D) {
  const head = { app: 'aprende', v: FU_V, dev: D.dev, day: D.day, at: D.at, n: D.n }; try { head.rap = rpForecast(RP_DAYS); } catch(e) { console.warn('[Aprende] cartes restantes', e); }   // lu par les rappels (js/rappels.js)
  if(typeof CompressionStream === 'undefined') return JSON.stringify({ ...head, d: D });
  return JSON.stringify({ ...head, z: await ghB64(await new Response(new Blob([JSON.stringify(D)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) });
}
async function fuUnpack(o) {
  if(!o || o.app !== 'aprende') throw new Error('fichier inconnu');
  if(o.v > FU_V) throw { txt: 'Ton autre appareil a une version plus récente de l\'appli. Ferme puis rouvre celle-ci pour la mettre à jour.' };
  if(o.d) return o.d;
  const bin = atob(o.z), a = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return JSON.parse(await new Response(new Blob([a]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
// Les fichiers d'un même appareil, réunis : l'état le plus récent de chaque carte, toutes les révisions
function fuView(files) {
  const V = { srs: {}, h: {}, undo: [], or: [], lt: [], since: 0 };
  files.sort((a, b) => a.at - b.at).forEach(D => {
    V.dev = D.dev; V.at = D.at; V.since = Math.max(V.since, D.since || 0); if(D.etat) V.etat = { ...(V.etat && V.etat.added ? { added: V.etat.added } : {}), ...D.etat };
    for(const s in D.srs) V.srs[s] = { ...V.srs[s], ...D.srs[s] };
    for(const k in D.h) { const m = new Map((V.h[k] || []).concat(D.h[k]).map(e => [e[0], e])); V.h[k] = [...m.values()]; }
    (D.undo || []).forEach(u => { if(V.h[u[0]]) V.h[u[0]] = V.h[u[0]].filter(e => e[0] !== u[1]); });
    V.undo.push(...(D.undo || [])); V.or.push(...(D.or || [])); V.lt.push(...(D.lt || []));
  });
  return V;
}
// Nouveaux fichiers des autres appareils depuis le dernier passage. from : ignorer les jours d'avant (déjà dans une sauvegarde complète) · mine : aussi les siens
async function fuFetch(C, from, mine) {
  const F = fuLoad(), a = dayStart(from ? new Date(from + 'T12:00:00').getTime() : (F.pull || Date.now()) - 864e5), months = [];
  for(let d = new Date(a), end = dayKeyOf().slice(0, 7); ; d = new Date(d.getFullYear(), d.getMonth() + 1, 1, 12)) { const m = dayKeyOf(d).slice(0, 7); months.push(m); if(m >= end || months.length > 14) break; }
  const devs = (await ghDir(C, FU_DIR)).filter(d => d.type === 'dir' && (mine || d.name !== F.id)), old = F.seen || {}, seen = {}, by = {}, todo = [];
  for(const L of await Promise.all(devs.flatMap(d => months.map(m => ghDir(C, `${FU_DIR}/${d.name}/${m}`))))) for(const f of L) {
    const m = f.path.match(/([^/]+)\/(\d{4}-\d\d)\/(\d\d)\.json$/); if(!m) continue;
    if(old[f.path] !== f.sha && !(from && `${m[2]}-${m[3]}` < from) && !(F.out && F.out.sha === f.sha)) todo.push([f, m[1]]); else seen[f.path] = f.sha;
  }
  for(let i = 0; i < todo.length; i += 4) await Promise.all(todo.slice(i, i + 4).map(async ([f, dev]) => {
    const o = await ghRead(C, f.path);
    try { (by[dev] = by[dev] || []).push(await fuUnpack(o)); } catch(e) { if(e && e.txt) throw e; console.warn('[Aprende] fichier de fusion illisible, ignoré', f.path, e); }
    seen[f.path] = f.sha;
  }));
  return { views: Object.values(by).filter(L => L.length).map(fuView), seen };
}
async function fuPull(C) {
  const at = Date.now(), F0 = fuLoad(), join = !!F0.first || at - (F0.pull || 0) > 40 * 864e5; let from = '', full = [];
  // Première réunion, ou très longue absence : on part de la dernière sauvegarde complète de chaque appareil
  const snaps = async () => {
    const by = {}, S = ghState(); for(const f of await ghList(C)) if(!f.safe && !by[f.dev]) by[f.dev] = f;
    for(const f of Object.values(by)) {
      if(!from || f.day < from) from = f.day;
      if(f.path === S.path) continue;                                                          // la sienne, qui vient d'ici
      const b = await ghRead(C, f.path); if(b && b.app === 'aprende' && Array.isArray(b.srs_revlog)) full.push(fuFromBackup(b, f.dev));
    }
  };
  if(join) { await snaps(); from = from ? dayKeyOf(dayAdd(dayStart(new Date(from + 'T12:00:00').getTime()), -1)) : dayKeyOf(dayAdd(dayStart(), -FU_WIN)); }
  const got = await fuFetch(C, from, join);
  if(!join && got.views.some(V => V.dev !== F0.id && !(V.dev in (F0.devs || {})))) await snaps();   // un appareil jamais vu : ses premiers fichiers ne remontent pas loin
  const views = full.concat(got.views);
  const res = views.length ? fuApply(views) : { n: 0, from: {} };
  const F = fuLoad(); F.cnt = F.cnt || {};
  F.first = false; F.pull = at; F.seen = join ? got.seen : { ...F.seen, ...got.seen }; F.devs = F.devs || {};
  const min = dayKeyOf(dayAdd(dayStart(), -40)).slice(0, 7); for(const p in F.seen) if((p.match(/(\d{4}-\d\d)\/\d\d\.json$/) || [])[1] < min) delete F.seen[p];
  views.forEach(V => { if(V.dev !== F.id) F.devs[V.dev] = Math.max(F.devs[V.dev] || 0, V.at || 0); });
  for(const d in F.devs) if(!d.includes('-') && Object.keys(F.devs).some(x => x.startsWith(d + '-'))) delete F.devs[d];
  fuSave(fuScan(F));
  return res;
}
async function fuPush(C, leave) {
  if(rpg) rpgSync(true);   // l'XP de la séance est comptée avant l'envoi
  const F = fuScan(fuLoad()); if(!F.cnt) { F.cnt = {}; fuCount(F); } fuSave(F);
  const B = fuBuild(F), D = B.D; if(F.out && F.out.day === D.day && F.out.sig === B.sig) return false;
  const path = `${FU_DIR}/${F.id}/${D.day.slice(0, 7)}/${D.day.slice(8)}.json`;
  const sha = await ghPut(C, path, await fuPack(D), `Fusion ${F.id} : ${D.n} révisions`, F.out && F.out.day === D.day ? F.out.sha : undefined, leave);
  const G = fuLoad(); G.out = { day: D.day, sig: B.sig, sha, mark: B.mark }; G.push = D.at; fuSave(G);
  return true;
}
function fuDirty() { const F = fuScan(fuLoad()); fuSave(F); if(!F.cnt) return true; const B = fuBuild(F); return !(F.out && F.out.day === B.D.day && F.out.sig === B.sig); }

// ── Quand ? ── à l'ouverture, au retour dans l'appli, en la quittant, et toutes les quelques minutes pendant qu'elle est ouverte
let _fuHold = 0, _fuWait = [], _fuAgain = '';
function fuHold() { return Date.now() < _fuHold; }   // le bilan de la nuit du héros attend de savoir ce qui a été fait sur l'autre appareil
function fuHoldStart() { const F = crsJ(FU_KEY, null); _fuHold = crsJ('gh_backup', null) && !(F && F.off) && navigator.onLine !== false ? Date.now() + 8000 : 0; if(_fuHold) setTimeout(() => { if(_fuHold && !fuHold()) fuHoldEnd(); }, 8100); }
function fuHoldEnd() { const on = _fuHold; _fuHold = 0; const W = _fuWait; _fuWait = []; if(on) try { if(rpg) { rpgSync(true); if((document.querySelector('.screen.active') || {}).id === 'lang-select') renderHub(); } } catch(e) {} W.forEach(f => f()); }
function fuReady() { return fuHold() ? new Promise(ok => _fuWait.push(ok)) : Promise.resolve(); }
async function fuSync(o) {
  const C = ghConf(); if(!C || _ghBusy || navigator.onLine === false || srsState.simMode) return false;
  _ghBusy = 'fusion'; ghPaint();   // tout de suite : le verrou ci-dessous est asynchrone
  const go = async () => {
    try {
      let r = null, sent = false; if(o.pull) r = await fuPull(C); if(o.push) sent = await fuPush(C, o.leave);
      const F = fuLoad(); delete F.err; delete F.errAt; fuSave(F);
      if(r && r.n) showToast(`🔄 ${r.n.toLocaleString('fr-FR')} révision${r.n > 1 ? 's' : ''} reçue${r.n > 1 ? 's' : ''} de ton ${[...new Set(Object.keys(r.from).map(fuName))].join(' et de ton ')}`, 'correct-toast', 4000);
      return { ...r, sent };
    } catch(e) {
      console.warn('[Aprende] fusion', e && (e.status || e.txt || e.message || e)); const F = fuLoad(); F.err = e && (e.net || e.status || e.txt) ? ghErrText(e) : 'La fusion a échoué. Rien n\'a été perdu : dis-le à Claude.'; F.errAt = Date.now(); fuSave(F);
      return false;
    } finally { _ghBusy = false; fuHoldEnd(); ghPaint(); fuNext(); }
  };
  return navigator.locks ? navigator.locks.request('aprende-fusion', { ifAvailable: true }, l => { if(l) return go(); _ghBusy = false; ghPaint(); return false; }) : go();   // un seul onglet à la fois
}
function fuNext() { const e = _fuAgain; _fuAgain = ''; if(e) setTimeout(() => fuTick(e), 50); }
async function fuTick(ev) {
  try {
    if(!fuOn() || navigator.onLine === false || srsState.simMode) return false;
    if(_ghBusy) { if(ev) _fuAgain = ev; return false; }
    const F = fuLoad(), now = Date.now(), open = ev === 'boot' || ev === 'show';
    if(F.err && !ev && now - (F.errAt || 0) < FU_RETRY) return false;
    const pull = ev === 'boot' || !!F.first || (ev === 'show' ? now - (F.pull || 0) > 20e3 : ev !== 'hide' && now - (F.pull || 0) > FU_PULL);
    const push = (open || ev === 'hide' || pull || now - (F.push || 0) > FU_PUSH) && fuDirty();
    return pull || push ? await fuSync({ pull: pull && ev !== 'hide', push, leave: ev === 'hide' }) : false;
  } finally { if(!_ghBusy) fuHoldEnd(); }
}
function fuResume() { fuReset(); ghPaint(); return fuTick('boot'); }
// Une sauvegarde vient de remplacer la progression : sans pause, la fusion ramènerait aussitôt tout ce qu'elle a effacé
function fuAfterImport() { if(crsJ(FU_KEY, null)) fuReset(!!ghConf()); ghPaint(); }
// Révision annulée : à retirer aussi des autres appareils
function fuUndone(key, ts) { const F = crsJ(FU_KEY, null); if(!F || !F.id) return; F.undo = (F.undo || []).concat([[key, ts, Date.now(), 1]]).slice(-400); fuSave(F); }

fuHoldStart();
// Avant les autres écouteurs (ce fichier est chargé avant init.js) : le héros attend le retour des nouvelles
let _fuAway = 0;
document.addEventListener('visibilitychange', () => { if(document.hidden) _fuAway = Date.now(); else if(_fuAway && Date.now() - _fuAway > 60e3) fuHoldStart(); });
window.addEventListener('online', () => fuTick('show'));
window.addEventListener('focus', () => { if(!document.hidden && Date.now() - (crsJ(FU_KEY, {}) || {}).pull > 20e3) fuTick('show'); });   // ordinateur : la page est restée visible pendant qu'on révisait sur l'iPhone
// Deux onglets ouverts : ce que l'autre vient d'écrire est relu
window.addEventListener('storage', e => {
  const k = String(e.key || '').replace(/~z$/, '').replace(/_z$/, '');
  if(FU_STORES[k]) FU_STORES[k].drop(); if(k === 'srs_revlog') srsRevlogInvalidateCache();
  if(k === 'rpg' && rpg && !rpg._noSave) { const r = crsJ('rpg', null); if(r && r.lvl) rpg = r; } if(k === 'xp') state.xp = parseInt(e.newValue || '0', 10) || state.xp;
});
