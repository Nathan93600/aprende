// ¡Aprende! — js/srs-types.js : écran Réviser — filtre par type de carte et « Autre carte »
// Le filtre ne change ni le calendrier ni les compteurs : il choisit seulement ce qui sort maintenant.
// « Autre carte » repousse la carte affichée à la fin de la séance, sans la noter.
// ── Paquets à part ── conjugaison, cartes en plus, grammaire : chacun son stockage, le reste de Réviser les traite pareil
const SRS_DECKS = [
  { flag: 'conj', is: k => conjIsKey(k), load: () => conjLoad(), save: d => conjSave(d), rec: () => conjNewRec(), html: (c, h) => conjCardHTML(c, h), check: () => conjCheck(), entry: k => conjEntryByKey(k), turn: true },
  { flag: 'xc', is: k => xcIsKey(k), load: () => xcLoad(), save: d => xcSave(d), rec: k => xcNewRec(k), html: (c, h) => xcCardHTML(c, h), check: () => xcCheck(), entry: k => xcEntryByKey(k) },
  { flag: 'gram', is: k => gramIsKey(k), load: () => gramLoad(), save: d => gramSave(d), rec: () => gramNewRec(), html: (c, h) => gramCardHTML(c, h), check: () => gramCheck(), entry: k => gramEntryByKey(k), turn: true },
];   // turn : la carte change de phrase à chaque réussite (compteur p)
function srsDeckOf(key) { return SRS_DECKS.find(d => d.is(key)) || null; }

const SRS_TYPES = {
  new:    { icon: '🆕', name: 'Nouvelles',   ok: e => !e.reps && !e.xc },   // mêmes cartes que le compteur 🆕
  rev:    { icon: '🔄', name: 'À revoir',    ok: e => !!e.reps || !!e.xc },   // mêmes cartes que le compteur 🔄, y compris celles qu'on vient de commencer
  mine:   { icon: '✨', name: 'Mes mots',    ok: (e, lang) => srsIsBase(e) && srsIsPerso(lang, e.key) },
  conj:   { icon: '🔁', name: 'Conjugaison', ok: e => !!e.conj, langs: ['es'] },
  gram:   { icon: '🧩', name: 'Grammaire',   ok: e => !!e.gram, langs: ['en'] },
  prod:   { icon: '🗣️', name: 'Production',  ok: e => e.xc === 'prod' },
  ecoute: { icon: '🎧', name: 'Écoute',      ok: e => e.xc === 'ecoute', langs: ['es', 'en'] },
};
function srsIsBase(e) { return !e.conj && !e.xc && !e.gram; }
function srsTypeOk(type, lang) { const T = SRS_TYPES[type]; return T ? e => T.ok(e, lang) : () => true; }

function srsSetType(type) {
  srsState.typeFilter = SRS_TYPES[type] ? type : null;
  srsState.currentCard = null; srsState.fxPrevPct = null; srsState.sessionDone = 0;
  try { haptic('light'); } catch(e) {}
  srsRefresh();
}
function srsRenderTypes() {
  const box = document.getElementById('srs-types'), sel = document.getElementById('srs-type-sel'); if(!box || !sel) return;
  box.hidden = !!srsState.sessionFilter; if(box.hidden) return;
  const cur = srsState.typeFilter || '', n = srsState.typeCount || {};
  const html = `<option value="">🃏 Toutes · ${n.all || 0}</option>` + Object.entries(SRS_TYPES).filter(([, T]) => !T.langs || T.langs.includes(srsState.lang))
    .map(([id, T]) => `<option value="${id}">${T.icon} ${T.name} · ${n[id] || 0}</option>`).join('');
  if(sel._html !== html) { sel.innerHTML = html; sel._html = html; }
  sel.value = cur; sel.classList.toggle('on', !!cur);
}

// Repousser la carte affichée à la fin de la séance (rien n'est noté)
function srsSkip() {
  const c = srsState.currentCard; if(!c) return;
  if(srsState.queue.length < 2) { showToast(srsState.typeFilter ? 'C\'est la seule carte de ce type pour l\'instant' : 'C\'est la dernière carte de la séance', 'correct-toast'); return; }
  srsState.skipped = (srsState.skipped || []).filter(k => k !== c.key).concat(c.key);
  srsState.currentCard = null;
  try { haptic('light'); } catch(e) {}
  srsRefresh();
}
// Cartes repoussées en fin de file, la plus anciennement repoussée d'abord
function srsSkipLast(queue) {
  const sk = srsState.skipped; if(!sk || !sk.length) return queue;
  const at = e => sk.indexOf(e.key);
  return queue.filter(e => at(e) < 0).concat(queue.filter(e => at(e) >= 0).sort((a, b) => at(a) - at(b)));
}

// Écran « plus rien de ce type » : second bouton pour revenir à toutes les cartes
function srsEmptySecond(label, fn) {
  let b = document.getElementById('srs-empty-add20');
  if(!label) { if(b) b.style.display = 'none'; return; }
  const add = document.getElementById('srs-empty-add');
  if(!b) { b = document.createElement('button'); b.id = 'srs-empty-add20'; b.className = 'btn fx-btn'; add.parentNode.insertBefore(b, add.nextSibling); }
  b.style.display = ''; b.textContent = label; b.onclick = fn;
}
