// ¡Aprende! — js/extra-cards.js : Cartes en plus dans Réviser : production (français → mot) et écoute (voix → phrase)
// ═══════════════════════════════════════════════
// CARTES EN PLUS : PRODUCTION ET ÉCOUTE
// ═══════════════════════════════════════════════
// Elles s'ajoutent aux cartes de base sans les remplacer, comme la conjugaison : paquet à part (« extra_srs »),
// clés « prod:en:mot » et « ecoute:en:mot », même algorithme FSRS, même historique (srs_revlog).
// Une carte en plus n'existe que pour un mot déjà bien connu (intervalle de la carte de base ≥ minIv jours)
// et ne tombe jamais le même jour que sa carte de base, ni que l'autre carte en plus du même mot.
const XC = {
  ecoute: { icon: '🎧', name: 'Écoute', def: 8, minIv: 4, langs: ['es', 'en'] },
  prod: { icon: '🗣️', name: 'Production', def: 8, minIv: 7, langs: ['es', 'en', 'ln'] },
};
const XC_NEW_MAX = 4;   // nouvelles cartes par jour et par type, au plus

let _xcCache = null;
function xcLoad() { if(_xcCache) return _xcCache; try { _xcCache = JSON.parse(localStorage.getItem('extra_srs') || '{}'); } catch(e) { _xcCache = {}; } return _xcCache; }
function xcSave(d) { _xcCache = d; try { localStorage.setItem('extra_srs', JSON.stringify(d)); } catch(e) { console.warn('[Aprende] cartes en plus non sauvegardées', e); } }
function xcInvalidateCache() { _xcCache = null; }
function xcIsKey(k) { return typeof k === 'string' && /^(prod|ecoute):/.test(k); }
function xcKey(kind, lang, word) { return kind + ':' + lang + ':' + word; }
function xcParse(key) { const a = key.indexOf(':'), b = key.indexOf(':', a + 1); return { kind: key.slice(0, a), lang: key.slice(a + 1, b), word: key.slice(b + 1) }; }
function xcNewRec(key) { return { ef: 2.5, interval: 0, reps: 0, due: Date.now(), lang: xcParse(key).lang, st: 'new' }; }
function xcPerDay(kind, lang) { lang = lang || (typeof srsState !== 'undefined' && srsState.lang) || currentLang; let v = parseInt(localStorage.getItem('xc_' + kind + '_per_day_' + lang), 10); if(isNaN(v)) v = parseInt(localStorage.getItem('xc_' + kind + '_per_day'), 10); return isNaN(v) ? XC[kind].def : v; }
function xcSetPerDay(kind, delta) {
  const lang = srsState.lang || currentLang, v = Math.min(40, Math.max(0, xcPerDay(kind, lang) + delta));
  try { localStorage.setItem('xc_' + kind + '_per_day_' + lang, String(v)); } catch(e) {}
  srsRefresh();
}

// Ce qu'on fait écouter : la phrase d'exemple si elle a une voix enregistrée, sinon le mot seul
const _xcNoAudio = new Set();
function xcListen(lang, data) {
  if(!data) return null;
  const m = (typeof AUDIO_MAP !== 'undefined' && AUDIO_MAP[lang]) || null; if(!m) return null;
  const has = t => typeof t === 'string' && t && !!m[t.replace(/\(.*?\)/g, '').trim()];
  let ex = '', fr = '';
  if(lang === 'en') {
    // « say » illustre souvent l'équivalent C1, pas le mot : on préfère la phrase qui contient le mot lui-même
    const list = [data.say, typeof PRON_DATA !== 'undefined' && PRON_DATA[data.en] ? PRON_DATA[data.en][0] : '', (xcSentence('en', data.en, data) || {}).text].filter(has);
    const t = list.find(x => xcFindInSentence(data.en, x)) || list[0];
    if(t) return { text: t, fr: '' };
  }
  if(lang === 'es') { const e = (typeof ES_EXAMPLES !== 'undefined' && ES_EXAMPLES[data.es]) || null; if(e) { ex = e[0]; fr = e[1] || ''; } }
  if(has(ex)) return { text: ex, fr };
  if(has(data[lang])) return { text: data[lang], fr: data.fr || '' };
  return null;
}
// ── Niveau 2 : une fois la carte réussie 3 fois (et revenant à 7 jours ou plus), on passe à la phrase ──
// Production : traduire la phrase d'exemple du français (ou, sans traduction, retrouver le mot dans la phrase).
// Écoute : comprendre la phrase et la traduire (ou, sans traduction, dictée en deux écoutes, sans ralenti).
function xcLevel(rec) { return rec && (rec.reps || 0) >= 3 && (rec.interval || 0) >= 7 ? 2 : 1; }
let _xcEnEx = null;
function xcSentence(lang, word, data) {
  if(lang === 'es') { const e = (typeof ES_EXAMPLES !== 'undefined' && ES_EXAMPLES[data && data.es || word]) || null; return e && e[0] && e[1] ? { text: e[0], fr: e[1] } : null; }
  if(lang === 'en') {
    if(!_xcEnEx) { _xcEnEx = {}; try { (COURSES.en.units || []).forEach(u => (u.w || []).forEach(w => { if(w && w[0] && w[2] && w[3] && !_xcEnEx[w[0]]) _xcEnEx[w[0]] = { text: w[2], fr: w[3] }; })); } catch(e) {} }
    return _xcEnEx[word] || null;
  }
  return null;
}
// Le mot tel qu'il apparaît dans la phrase (« to blend in » → « blend in », « vow » → « vowed »)
function xcFindInSentence(word, text) {
  const base = String(word).replace(/\(.*?\)/g, '').split(/\s+\/\s+/)[0].replace(/^(to|the|a|an|el|la|los|las|un|una)\s+/i, '').trim();
  if(!base || !text) return null;
  const esc = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/i[sz](e|ed|ing)\b/gi, 'i[sz]$1').replace(/\s+/g, '\\s+');   // cauterise = cauterize
  const m = new RegExp('(^|[^\\p{L}])(' + esc + '(?:s|es|ed|d|ing|ly)?)(?=$|[^\\p{L}])', 'iu').exec(text);
  return m ? { found: m[2], at: m.index + m[1].length } : null;
}
function xcMode(kind, lang, word, rec, d) {
  if(xcLevel(rec) < 2 || !d) return { lv: 1, mode: 'word' };
  const sent = xcSentence(lang, word, d);
  if(kind === 'prod') {
    if(sent) return { lv: 2, mode: 'trans', text: sent.text, tfr: sent.fr };
    const l = xcListen(lang, d), t = l && l.text !== d[lang] ? l.text : (d.say || '');
    const hit = xcFindInSentence(word, t);
    return hit ? { lv: 2, mode: 'cloze', text: t, hit } : { lv: 1, mode: 'word' };
  }
  const l = xcListen(lang, d);
  if(!l) return { lv: 1, mode: 'word' };
  if(sent && l.text === sent.text) return { lv: 2, mode: 'trans', text: sent.text, tfr: sent.fr };
  return { lv: 2, mode: 'dict2', text: l.text, tfr: l.fr };
}
// Phrase entière : on tolère quelques fautes (une lettre sur huit environ)
function xcJudgeSentence(typed, text) {
  const a = conjStrip(xcClean(typed)), b = conjStrip(xcClean(text));
  if(a === b) return 'ok';
  return xcDist(a, b) <= Math.max(2, Math.floor(b.length / 8)) ? 'near' : 'ko';
}
function xcEntry(key, rec, now) {
  const p = xcParse(key);
  return { ...srsEnsureFsrs({ ...(rec || xcNewRec(key)) }, now), key, lang: p.lang, xc: p.kind, word: p.word };
}
function xcEntryByKey(key) { if(!xcIsKey(key)) return null; const p = xcParse(key); if(!XC[p.kind]) return null; return xcEntry(key, xcLoad()[key], Date.now()); }

// Écriture principale d'un mot (« to ship sb » → « to ship [sb] ») : les cartes en plus suivent la même règle que les cartes de base
function xcBase(lang, word) { const k = srsKey(lang, word), t = srsTwinOf(k, lang, word); return t && srsLoad()[t] ? t.slice(lang.length + 1) : word; }
// Carte en plus masquée : l'écriture principale a déjà la même carte. Si elle ne l'a pas, celle-ci continue seule.
function xcHidden(key) { const p = xcParse(key), b = xcBase(p.lang, p.word); if(b === p.word) return false; const m = xcLoad()[xcKey(p.kind, p.lang, b)]; return !!(m && m.reps); }

// Cartes en plus à mêler à la file de Réviser
function xcQueue(lang, now) {
  const out = { learnNow: [], learnLater: [], reviews: [], news: [], waiting: 0 };
  const kinds = Object.keys(XC).filter(k => XC[k].langs.includes(lang)); if(!kinds.length) return out;
  const store = xcLoad(), data = srsLoad(), start = srsStartOfToday(), end = dayAdd(start, 1);
  const seen = {}, intro = {}, used = new Set(), base = w => xcBase(lang, w);
  srsRevlogLoad().forEach(r => {
    if(r[1] < start || !xcIsKey(r[0])) return;
    const p = xcParse(r[0]); if(p.lang !== lang) return;
    if(r[3] === 0) { (intro[p.kind] = intro[p.kind] || new Set()).add(r[0]); (seen[p.kind] = seen[p.kind] || new Set()).add(r[0]); }
    else if(r[3] === 2) (seen[p.kind] = seen[p.kind] || new Set()).add(r[0]);
    used.add(base(p.word));
  });
  // la carte de base est-elle « occupée » aujourd'hui (pas encore sue, à revoir ou déjà revue) ?
  const busy = word => { const c = data[srsKey(lang, word)]; return !c || !c.reps || srsIsIntraday(c) || c.due < end || (c.lr || 0) >= start; };
  for(const kind of kinds) {
    const cap = xcPerDay(kind, lang), due = [], have = new Set();
    for(const k in store) {
      const p = xcParse(k); if(p.kind !== kind || p.lang !== lang) continue;
      const e = xcEntry(k, store[k], now); if(!e.reps || xcHidden(k)) continue;
      have.add(base(p.word));
      if(srsIsIntraday(e)) { (e.due <= now ? out.learnNow : out.learnLater).push(e); used.add(base(p.word)); }
      else if(srsIsDue(e)) due.push(e);
    }
    if(cap <= 0) continue;
    let room = Math.max(0, cap - (seen[kind] ? seen[kind].size : 0));
    due.sort((a, b) => a.due - b.due);
    for(const e of due) { const w = base(e.word); if(room <= 0 || used.has(w) || busy(w)) { out.waiting++; continue; } out.reviews.push(e); used.add(w); room--; }
    let nNew = Math.min(room, Math.max(0, XC_NEW_MAX - (intro[kind] ? intro[kind].size : 0)));
    if(nNew <= 0) continue;
    // nouveaux : les mots les mieux connus d'abord
    const cands = [];
    for(const k in data) {
      if(!k.startsWith(lang + ':')) continue;
      const c = data[k]; if(!c.reps || (c.interval || 0) < XC[kind].minIv) continue;
      const word = k.slice(lang.length + 1); if(have.has(word) || base(word) !== word || used.has(word) || busy(word)) continue;
      cands.push([c.interval || 0, word]);
    }
    cands.sort((a, b) => b[0] - a[0] || (a[1] < b[1] ? -1 : 1));
    for(const [, word] of cands) {
      if(nNew <= 0) break;
      const key = xcKey(kind, lang, word); if(_xcNoAudio.has(key)) continue;
      const d = srsGetCardData(lang, word);
      if(!d || !d.fr || (kind === 'ecoute' && !xcListen(lang, d))) { _xcNoAudio.add(key); continue; }
      out.news.push(xcEntry(key, null, now)); used.add(word); nNew--;
    }
  }
  return out;
}

// ── Correction ──
function xcClean(s) { return conjClean(String(s).replace(/[’‘`´]/g, "'").replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/…|\.{3}/g, ' ').replace(/[«»"“”:]/g, ' ').replace(/-/g, ' ')); }
function xcDist(a, b) { try { return levenshtein(a, b); } catch(e) { return a === b ? 0 : 99; } }
// Production : le mot attendu (ou une de ses variantes « a / b »), article ou « to » facultatif
function xcJudgeWord(typed, word, lang) {
  const art = s => s.replace(/^(to|the|a|an|el|la|los|las|un|una)\s+/, '');
  const vars = new Set(); String(word).split(/\s+\/\s+/).concat([word]).forEach(v => { const c = xcClean(v); if(c) { vars.add(c); vars.add(art(c)); } });
  const t = xcClean(typed), ts = art(t); let best = 'ko';
  for(const v of vars) {
    if(v === t || v === ts) return 'ok';
    if(conjStrip(v) === conjStrip(t) || conjStrip(v) === conjStrip(ts)) { best = lang === 'es' ? 'accent' : 'ok'; if(best === 'ok') return 'ok'; continue; }
    const tol = v.length >= 12 ? 2 : v.length >= 5 ? 1 : 0;
    if(best === 'ko' && tol && Math.min(xcDist(conjStrip(v), conjStrip(t)), xcDist(conjStrip(v), conjStrip(ts))) <= tol) best = 'near';
  }
  return best;
}
// Écoute : la phrase entendue, sans tenir compte de la ponctuation ni des accents
function xcJudgeText(typed, text) {
  const a = conjStrip(xcClean(typed)), b = conjStrip(xcClean(text));
  if(a === b) return 'ok';
  return xcDist(a, b) <= Math.max(1, Math.floor(b.length / 15)) ? 'near' : 'ko';
}

// ── Affichage ──
function xcCardHTML(card, progHTML) {
  const kind = card.xc, lang = card.lang, d = srsGetCardData(lang, card.word) || { fr: (srsLoad()[srsKey(lang, card.word)] || {}).fr || '?' };
  const flag = (typeof SHUF_FLAGS !== 'undefined' && SHUF_FLAGS[lang]) || '';
  const md = xcMode(kind, lang, card.word, card, d);
  const listen = kind === 'ecoute' ? (md.lv === 2 ? { text: md.text, fr: md.tfr || '' } : (xcListen(lang, d) || { text: card.word, fr: d.fr || '' })) : null;
  srsState.xcPrompt = { kind, lang, word: card.word, fr: d.fr || '?', text: listen ? listen.text : (md.text || ''), tfr: listen ? listen.fr : (md.tfr || ''), mode: md.mode, lv: md.lv, hit: md.hit || null, plays: 0 };
  let badges = `<span class="fx-tag">${XC[kind].icon} ${XC[kind].name}</span>`;
  if(md.lv === 2) badges += '<span class="fx-tag" title="Réussie 3 fois : on passe à la phrase">⭐ Niveau 2</span>';
  if(srsIsIntraday(card)) badges += '<span class="fx-tag">⏳ Apprentissage</span>';
  const keys = lang === 'es' ? `<div class="conj-keys">${['á', 'é', 'í', 'ó', 'ú', 'ñ'].map(ch => `<button type="button" onclick="conjType('${ch}')">${ch}</button>`).join('')}</div>` : '';
  const n = xcClean(card.word.split(/\s+\/\s+/)[0]).split(' ').filter(Boolean).length;
  const P = srsState.xcPrompt;
  let top, ph = kind === 'prod' ? 'Tape-le, ou dis-le à voix haute' : 'Tape ce que tu entends';
  if(kind === 'prod' && P.mode === 'trans') {
    top = `<div class="xc-label">Traduis la phrase</div><div class="xc-fr">« ${crsEsc(P.tfr)} »</div><div class="conj-fr">avec : ${crsEsc(d.fr || '?')}</div>`;
    ph = 'Tape la phrase, ou dis-la à voix haute';
  } else if(kind === 'prod' && P.mode === 'cloze') {
    const t = P.text, h = P.hit;
    top = `<div class="xc-label">Complète la phrase</div><div class="xc-fr xc-cloze">${crsEsc(t.slice(0, h.at))}<span class="xc-gap">_____</span>${crsEsc(t.slice(h.at + h.found.length))}</div><div class="conj-fr">${crsEsc(d.fr || '?')}</div>`;
  } else if(kind === 'prod') {
    top = `<div class="xc-label">Comment dit-on…</div><div class="xc-fr">${crsEsc(d.fr || '?')}</div><div class="conj-fr">${n} mot${n > 1 ? 's' : ''}</div>`;
  } else if(P.mode === 'trans') {
    top = `<div class="xc-label">Écoute, puis dis ce que ça veut dire</div>
       <div class="xc-play"><button type="button" onclick="xcPlay()" aria-label="Écouter">▶︎ Écouter</button><button type="button" onclick="xcPlay(0.75)" aria-label="Écouter lentement">🐢 Lent</button></div>`;
    ph = 'Ce que ça veut dire, en français';
  } else if(P.mode === 'dict2') {
    top = `<div class="xc-label">Dictée : deux écoutes, vitesse normale</div>
       <div class="xc-play"><button type="button" id="xc-play-btn" onclick="xcPlay()" aria-label="Écouter">▶︎ Écouter (2)</button></div>`;
  } else {
    top = `<div class="xc-label">Écoute, puis retrouve ce qui est dit</div>
       <div class="xc-play"><button type="button" onclick="xcPlay()" aria-label="Écouter">▶︎ Écouter</button><button type="button" onclick="xcPlay(0.75)" aria-label="Écouter lentement">🐢 Lent</button></div>`;
  }
  return `
    <div class="fx-chip">${flag}${badges}</div>
    <div class="fx-body conj-body">
      ${top}
      <div class="conj-entry" id="conj-entry">
        <input type="text" id="conj-inp" class="conj-inp" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${ph}" aria-label="Ta réponse">
        ${keys}
        <div class="xc-btns">${kind === 'ecoute' && P.mode === 'trans' ? '<button type="button" class="fx-fiche conj-check" onclick="xcCheck(true)">Voir la traduction</button>' : '<button type="button" class="fx-fiche conj-check" onclick="xcCheck()">Vérifier</button><button type="button" class="fx-fiche xc-reveal" onclick="xcCheck(true)">Révéler</button>'}</div>
      </div>
      <div class="conj-result" id="conj-result" style="display:none"></div>
    </div>
    ${progHTML}`;
}
function xcPlay(rate) {
  const p = srsState.xcPrompt; if(!p || !p.text) return;
  if(p.mode === 'dict2') {
    if(p.plays >= 2) return; p.plays++; rate = 0;
    const b = document.getElementById('xc-play-btn'); if(b) { b.textContent = p.plays >= 2 ? '▶︎ Plus d\'écoute' : '▶︎ Écouter (1)'; b.disabled = p.plays >= 2; }
  }
  try { if(!playRecorded(p.lang, p.text, rate || 0, () => crsSpeak(p.lang, p.text, true))) crsSpeak(p.lang, p.text, true); } catch(e) {}
}
// Vérifie ce qui est tapé ; reveal = true : on montre la réponse sans rien taper et on se note soi-même
function xcCheck(reveal) {
  const p = srsState.xcPrompt, inp = document.getElementById('conj-inp');
  if(!p || !inp || srsState.revealed) return;
  const typed = inp.value.trim();
  if(!typed && !reveal) { inp.focus(); return; }
  let verdict = null;
  if(typed) {
    if(p.kind === 'prod' && p.mode === 'trans') verdict = xcJudgeSentence(typed, p.text);
    else if(p.kind === 'prod' && p.mode === 'cloze') verdict = xcJudgeWord(typed, p.hit.found, p.lang) === 'ko' ? xcJudgeWord(typed, p.word, p.lang) : xcJudgeWord(typed, p.hit.found, p.lang);
    else if(p.kind === 'prod') verdict = xcJudgeWord(typed, p.word, p.lang);
    else if(p.mode === 'trans') verdict = null;   // une traduction libre ne se corrige pas automatiquement : à toi de juger
    else verdict = xcJudgeText(typed, p.text);
  }
  const good = verdict === null ? null : (verdict === 'ok' || verdict === 'near');
  srsState.revealed = true; srsState.conjGood = good;
  document.getElementById('conj-entry').style.display = 'none';
  const wrote = `<span>Tu as écrit « ${crsEsc(typed)} ».</span>`;
  const head = verdict === null ? '<b>À toi de juger</b><span>Tu l\'avais ? Note-toi honnêtement.</span>'
    : verdict === 'ok' ? '<b class="ok">✅ Juste</b>'
    : verdict === 'near' ? `<b class="ok">✅ À une lettre près</b>${wrote}`
    : verdict === 'accent' ? `<b class="ko">Presque : l'accent compte</b>${wrote}`
    : `<b class="ko">❌ Pas tout à fait</b>${wrote}`;
  let body;
  if(p.kind === 'prod' && p.mode === 'trans') {
    body = `<div class="xc-ans small">« ${crsEsc(p.text)} »</div><div class="conj-why"><b>${crsEsc(p.word)}</b> = ${crsEsc(p.fr)}${typed && verdict === null ? '' : ''}</div>`;
  } else if(p.kind === 'prod' && p.mode === 'cloze') {
    body = `<div class="xc-ans">${crsEsc(p.hit.found)}</div><div class="conj-why">« ${crsEsc(p.text)} »</div>`;
  } else if(p.kind === 'ecoute' && p.mode === 'trans') {
    body = `<div class="xc-ans small">« ${crsEsc(p.text)} »</div><div class="conj-why">${crsEsc(p.tfr)}<br><b>${crsEsc(p.word)}</b> = ${crsEsc(p.fr)}</div>`;
  } else if(p.kind === 'prod') {
    const d = srsGetCardData(p.lang, p.word), l = d ? xcListen(p.lang, d) : null, ex = l && l.text !== p.word ? l : null;
    body = `<div class="xc-ans">${crsEsc(p.word)}</div>${ex ? `<div class="conj-why">« ${crsEsc(ex.text)} »${ex.fr ? '<br>' + crsEsc(ex.fr) : ''}</div>` : ''}`;
  } else {
    body = `<div class="xc-ans small">« ${crsEsc(p.text)} »</div><div class="conj-why">${p.tfr && p.text !== p.word ? crsEsc(p.tfr) + '<br>' : ''}<b>${crsEsc(p.word)}</b> = ${crsEsc(p.fr)}</div>`;
  }
  const fiche = typeof ficheHas === 'function' && ficheHas(p.lang, p.word) ? `<button type="button" class="fx-fiche" onclick="openFiche(srsState.xcPrompt.lang, srsState.xcPrompt.word)">＋ Fiche</button>` : '';
  const res = document.getElementById('conj-result');
  res.innerHTML = head + body + fiche;
  res.style.display = 'block';
  inp.blur();
  const top = document.querySelector('.srs-card.top'); if(top) top.classList.add('revealed');
  document.querySelectorAll('#srs-grade-area .srs-grade-good, #srs-grade-area .srs-grade-easy').forEach(b => { b.disabled = good === false; });
  const ga = document.getElementById('srs-grade-area'); ga.style.display = 'block';
  try { ga.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch(e) {}
  try { if(verdict !== null) { haptic(good ? 'light' : 'error'); if(typeof SFX !== 'undefined' && SFX.sfxEnabled()) (good ? SFX.playCorrect : SFX.playWrong)(); } } catch(e) {}
  try { if(p.kind === 'prod') crsSpeak(p.lang, p.word); } catch(e) {}
}
// Réglages « Cartes en plus » de l'écran Réviser
function xcUpdateRows() {
  const box = document.getElementById('srs-more'); if(!box) return;
  const lang = srsState.lang, on = !srsState.sessionFilter;
  box.style.display = on ? '' : 'none'; if(!on) return;
  const sum = [];
  if(lang === 'es' && typeof conjPerDay === 'function') sum.push('conjugaison ' + conjPerDay());
  if(lang === 'en' && typeof gramPerDay === 'function') sum.push('grammaire ' + gramPerDay());
  for(const kind of Object.keys(XC)) {
    const row = document.getElementById('srs-' + kind + '-row'), ok = XC[kind].langs.includes(lang);
    if(row) row.style.display = ok ? '' : 'none';
    if(!ok) continue;
    const v = document.getElementById('srs-' + kind + '-value'); if(v) v.textContent = xcPerDay(kind, lang);
    sum.push(XC[kind].name.toLowerCase() + ' ' + xcPerDay(kind, lang));
  }
  const s = document.getElementById('srs-more-sum'); if(s) s.textContent = sum.join(' · ');
}
