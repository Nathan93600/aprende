// ¡Aprende! — js/confus.js : Atelier « mots confondus »
// ═══════════════════════════════════════════════
// Les mots que tu rates le plus sont souvent confondus avec des voisins de même sens (then again / even so,
// aguantar / soportar). L'atelier les met face à face : une phrase à trous, le bon mot parmi ses voisins,
// puis la nuance de chacun. Une erreur rapproche la carte du mot (elle revient demain dans Réviser).
const CF_SIZE = 8;
// Familles connues à l'avance ; s'y ajoutent, pour chaque mot difficile, les mots de l'appli de même sens
const CF_FAMILIES = {
  en: [
    ['then again', 'all the same', 'even so', 'either way', 'even though', 'that being said', 'having said that', 'though'],
    ['make do', 'get by', 'cope'],
    ['thwart', 'foil', 'hinder', 'stand in my way'],
    ['factory', 'plant', 'facility', 'mill', 'works'],
    ['beefy', 'hefty', 'burly'],
    ['trail behind', 'trample', 'lag behind'],
    ['stow', 'stew', 'store'],
    ['take for granted', 'assume', 'take it for granted'],
    ['provided that', 'as long as', 'unless'],
    ['upheaval', 'turmoil', 'uproar'],
    ['preclude', 'prevent', 'rule out'],
  ],
  es: [
    ['aguantar', 'soportar', 'tolerar', 'aguantarse'],
    ['maña', 'habilidad', 'destreza', 'apaño'],
    ['chapuzas', 'chapuza', 'chapucero', 'ñapa'],
    ['nevera', 'congelador', 'frigorífico'],
    ['no parar quieto', 'no estarse quieto', 'inquieto'],
    ['por fin', 'al final', 'finalmente'],
    ['todavía', 'aún', 'ya'],
  ],
};
let cf = null;

function cfNorm(s) { return String(s || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/^(to|the|a|an|el|la|los|las|un|una)\s+/, '').trim(); }
// Phrase d'exemple d'un mot (avec sa traduction si elle existe)
function cfSentence(lang, word, d) {
  const s = typeof xcSentence === 'function' ? xcSentence(lang, word, d) : null;
  if(s) return s;
  if(lang === 'en') {
    const t = (d && d.say) || (typeof PRON_DATA !== 'undefined' && PRON_DATA[word] ? PRON_DATA[word][0] : '');
    if(t) return { text: t, fr: '' };
  }
  return null;
}
// Les mots les plus ratés : « Encore » sur 30 jours, puis les oublis
function cfHardest(lang) {
  const since = Date.now() - 30 * 864e5, enc = {}, data = srsLoad();
  srsRevlogLoad().forEach(r => { if(r[1] >= since && r[2] === 0 && r[0].startsWith(lang + ':')) enc[r[0]] = (enc[r[0]] || 0) + 1; });
  for(const k in data) { const c = data[k]; if(k.startsWith(lang + ':') && c && (c.lapses || 0) >= 2) enc[k] = (enc[k] || 0) + c.lapses; }
  return Object.entries(enc).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ key: k, word: k.slice(lang.length + 1), n }));
}
// Voisins d'un mot : sa famille connue + les mots de l'appli de même sens
function cfNeighbours(lang, word, fr, pool) {
  const out = [], seen = new Set([cfNorm(word)]);
  const add = w => { const n = cfNorm(w); if(!n || seen.has(n)) return; const d = srsGetCardData(lang, w); if(!d || !d.fr) return; seen.add(n); out.push({ word: d[lang] || w, fr: d.fr }); };
  (CF_FAMILIES[lang] || []).forEach(fam => { if(fam.some(w => cfNorm(w) === cfNorm(word))) fam.forEach(add); });
  if(typeof crsTooClose === 'function') for(const p of pool) { if(out.length >= 6) break; if(crsTooClose([word, fr], [p.word, p.fr])) add(p.word); }
  return out;
}
// Questions : phrase à trous, le bon mot parmi 2 ou 3 voisins
function cfBuild(lang) {
  const data = srsLoad(), pool = [];
  for(const k in data) { if(!k.startsWith(lang + ':')) continue; const c = data[k]; if(c && c.fr) pool.push({ word: k.slice(lang.length + 1), fr: c.fr }); }
  const targets = cfHardest(lang).map(x => x.word);
  (CF_FAMILIES[lang] || []).forEach(f => f.forEach(w => { if(!targets.includes(w) && srsGetCardData(lang, w)) targets.push(w); }));
  const qs = [], used = new Set();
  for(const w of targets) {
    if(qs.length >= CF_SIZE) break;
    const d = srsGetCardData(lang, w); if(!d || !d.fr) continue;
    const word = d[lang] || w; if(used.has(cfNorm(word))) continue;
    const sent = cfSentence(lang, word, d); if(!sent) continue;
    const hit = typeof xcFindInSentence === 'function' ? xcFindInSentence(word, sent.text) : null; if(!hit) continue;
    const nb = cfNeighbours(lang, word, d.fr, pool).filter(x => !(typeof xcFindInSentence === 'function' && xcFindInSentence(x.word, sent.text)));
    if(nb.length < 2) continue;
    used.add(cfNorm(word));
    const opts = shuffle([{ word, fr: d.fr, ok: true }, ...shuffle(nb).slice(0, 3)]);
    qs.push({ word, fr: d.fr, sent, hit, opts });
  }
  return qs;
}
let _cfCountCache = {};
function cfCount(lang) {
  const c = _cfCountCache[lang]; if(c && Date.now() - c.t < 120000) return c.n;
  let n = 0; try { n = cfBuild(lang).length; } catch(e) {}
  _cfCountCache[lang] = { n, t: Date.now() }; return n;
}
let _cfLater = 0;
function cfUpdateBtn(now) {
  const b = document.getElementById('srs-confus-btn'); if(!b) return;
  const lang = srsState.lang, on = !srsState.sessionFilter && ['en', 'es'].includes(lang), c = _cfCountCache[lang];
  // compte à refaire : après l'affichage de la carte, pour que Réviser s'ouvre tout de suite
  if(on && !(c && Date.now() - c.t < 120000) && !now) { clearTimeout(_cfLater); _cfLater = setTimeout(() => cfUpdateBtn(true), 700); if(!c) { b.style.display = 'none'; return; } }
  const n = !on ? 0 : now ? cfCount(lang) : c ? c.n : 0;
  b.style.display = n >= 3 ? '' : 'none';
  if(n >= 3) b.innerHTML = `🔀 Mots confondus · ${n} question${n > 1 ? 's' : ''}`;
}
function cfOpen(lang) {
  const qs = cfBuild(lang);
  if(qs.length < 3) { try { showToast('Pas assez de mots confondus pour l\'instant', 'correct-toast'); } catch(e) {} return; }
  _cfCountCache = {};
  cf = { lang, qs, i: 0, pick: null, ok: 0, ko: [] };
  cfRender(); document.getElementById('crs-modal').classList.add('show');
}
function cfTip(lang, w) { try { const f = ficheFind(lang, w); return f && f.fb && f.fb.tip ? f.fb.tip : ''; } catch(e) { return ''; } }
function cfRender() {
  const box = document.getElementById('crs-modal-box'); if(!box || !cf) return;
  const esc = crsEsc, n = cf.qs.length;
  const head = sub => `<div class="lz-top"><b>🔀 Mots confondus</b><span>${sub}</span><button type="button" class="pw-x" onclick="crsCloseModal()" aria-label="Fermer">✕</button></div>`;
  if(cf.i >= n) {
    box.innerHTML = `<div class="lz">${head('Terminé')}
      <div class="lz-score"><div style="--c:var(--mint)"><b>${cf.ok + (cf.close || 0)}</b><span>bien choisi${cf.ok + (cf.close || 0) > 1 ? 's' : ''}${cf.close ? ` (dont ${cf.close} synonyme${cf.close > 1 ? 's' : ''})` : ''}</span></div><div style="--c:var(--coral)"><b>${cf.ko.length}</b><span>confondu${cf.ko.length > 1 ? 's' : ''}</span></div></div>
      ${cf.ko.length ? `<div class="pw-list-h"><span>Reviennent demain dans Réviser</span></div>${cf.ko.map(q => `<div class="pw-item"><div><b>${esc(q.word)}</b><small>${esc(q.fr)}</small></div></div>`).join('')}` : '<div class="pw-msg ok">Aucune confusion. Bravo !</div>'}
      <button type="button" class="gbtn" style="width:100%;margin-top:.8rem" onclick="cfOpen(cf.lang)">Une autre série</button>
      <button type="button" class="gbtn ghost" style="width:100%;margin-top:.5rem" onclick="crsCloseModal()">Fermer</button></div>`;
    box.scrollTop = 0; return;
  }
  const q = cf.qs[cf.i], t = q.sent.text, h = q.hit, done = cf.pick !== null;
  const shown = done ? `${esc(t.slice(0, h.at))}<b class="cf-fill">${esc(h.found)}</b>${esc(t.slice(h.at + h.found.length))}`
    : `${esc(t.slice(0, h.at))}<span class="xc-gap">_____</span>${esc(t.slice(h.at + h.found.length))}`;
  const opts = q.opts.map((o, k) => {
    let cls = 'cf-opt'; if(done) cls += o.ok ? ' ok' : k === cf.pick ? (q.close ? ' close' : ' ko') : ' dim';
    const tip = done ? cfTip(cf.lang, o.word) : '';
    return `<button type="button" class="${cls}" ${done ? 'disabled' : `onclick="cfChoose(${k})"`}><b>${esc(o.word)}</b>${done ? `<small>${esc(o.fr)}${tip ? '<br>💡 ' + esc(tip) : ''}</small>` : ''}</button>`;
  }).join('');
  box.innerHTML = `<div class="lz">${head(`${cf.i + 1}/${n}`)}
    <div class="xc-label">Quel mot va dans la phrase ?</div>
    <div class="cf-sent">« ${shown} »</div>${q.sent.fr ? `<div class="lz-fr">${esc(q.sent.fr)}</div>` : ''}
    ${done && q.close ? `<div class="cf-note">🟡 <b>${esc(q.opts[cf.pick].word)}</b> peut aussi marcher ici : même sens. La phrase d'origine dit <b>${esc(q.word)}</b> ; regarde la nuance de chacun.</div>` : ''}
    <div class="cf-opts">${opts}</div>
    ${done ? `<button type="button" class="gbtn" style="width:100%;margin-top:.8rem" onclick="cfNext()">${cf.i + 1 < n ? 'Suivant' : 'Voir le bilan'}</button>` : ''}</div>`;
  box.scrollTop = 0;
}
function cfChoose(k) {
  if(!cf || cf.pick !== null) return;
  const q = cf.qs[cf.i]; cf.pick = k;
  if(q.opts[k].ok) { cf.ok++; try { haptic('light'); if(typeof SFX !== 'undefined' && SFX.sfxEnabled()) SFX.playCorrect(); } catch(e) {} }
  else if(cfAlsoFits(q, q.opts[k])) { cf.close = (cf.close || 0) + 1; q.close = true; }   // même sens : possible aussi, pas de pénalité
  else { cf.ko.push(q); try { crsMissToSrs(cf.lang, { t: 'cf', w: [q.word] }); haptic('error'); if(typeof SFX !== 'undefined' && SFX.sfxEnabled()) SFX.playWrong(); } catch(e) {} }
  try { crsSpeak(cf.lang, q.sent.text); } catch(e) {}
  cfRender();
}
// Un voisin qui partage un sens précis avec le mot (même traduction) peut souvent aller dans la phrase
function cfAlsoFits(q, o) {
  try { const a = crsSenses(q.fr), b = crsSenses(o.fr); for(const x of a) if(b.has(x)) return true; } catch(e) {}
  return false;
}
function cfNext() { if(!cf) return; cf.i++; cf.pick = null; cfRender(); }
