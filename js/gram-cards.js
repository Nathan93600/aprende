// ¡Aprende! — js/gram-cards.js : cartes de grammaire anglaise dans Réviser (phrase à trou, réponse à taper)
// ═══════════════════════════════════════════════
// Même principe que la conjugaison espagnole : paquet à part (« gram_srs »), clés « gram:règle|n », même algorithme,
// même historique (srs_revlog). Contenu : courses/grammar_en.js. Une carte = 2 phrases d'une règle, en alternance.
const GRAM_NEW_MAX = 4, GRAM_PER_CARD = 2;
let _gramCache = null, _gramIdx = null;
function gramLoad() { if(_gramCache) return _gramCache; try { _gramCache = JSON.parse(localStorage.getItem('gram_srs') || '{}'); } catch(e) { _gramCache = {}; } return _gramCache; }
function gramSave(d) { _gramCache = d; try { localStorage.setItem('gram_srs', JSON.stringify(d)); } catch(e) { console.warn('[Aprende] grammaire non sauvegardée', e); } }
function gramInvalidateCache() { _gramCache = null; }
function gramIsKey(k) { return typeof k === 'string' && k.startsWith('gram:'); }
function gramNewRec() { return { ef: 2.5, interval: 0, reps: 0, due: Date.now(), lang: 'en', st: 'new' }; }
function gramPerDay() { const v = parseInt(localStorage.getItem('gram_per_day'), 10); return isNaN(v) ? 8 : v; }
function gramSetPerDay(delta) { try { localStorage.setItem('gram_per_day', String(Math.min(40, Math.max(0, gramPerDay() + delta)))); } catch(e) {} srsRefresh(); }
// Règle et numéro d'une carte ; null si la règle n'existe plus
function gramParse(key) {
  if(!_gramIdx) { _gramIdx = {}; GRAMMAR_EN.forEach(r => { _gramIdx[r.id] = r; }); }
  const [id, n] = String(key).slice(5).split('|'), rule = _gramIdx[id], i = +n;
  return rule && i >= 0 && rule.s[i * GRAM_PER_CARD] ? { rule, i } : null;
}
// Ordre d'arrivée : les règles urgentes d'abord, leurs trois cartes étalées et mêlées aux règles suivantes
let _gramOrder = null;
function gramOrder() {
  if(_gramOrder) return _gramOrder;
  const all = []; GRAMMAR_EN.forEach((r, ri) => { for(let i = 0; i * GRAM_PER_CARD < r.s.length; i++) all.push([ri + 2 * i, ri, 'gram:' + r.id + '|' + i]); });
  return (_gramOrder = all.sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]));
}
function gramEntry(key, rec, now) { const g = gramParse(key); return { ...srsEnsureFsrs({ ...(rec || gramNewRec()) }, now), key, lang: 'en', gram: true, word: g.rule.t }; }
function gramEntryByKey(key) { return gramIsKey(key) && gramParse(key) ? gramEntry(key, gramLoad()[key], Date.now()) : null; }

// Cartes de grammaire à mêler à la file de Réviser (anglais seulement)
function gramQueue(now) {
  const out = { learnNow: [], learnLater: [], reviews: [], news: [], waiting: 0 };
  const cap = gramPerDay(), store = gramLoad();
  if(cap <= 0) return out;   // réglage à 0 : plus aucune carte de grammaire
  const start = srsStartOfToday(), seen = new Set(), intro = new Set(), due = [];
  srsRevlogLoad().forEach(r => { if(r[1] >= start && gramIsKey(r[0])) { if(r[3] === 0) { intro.add(r[0]); seen.add(r[0]); } else if(r[3] === 2) seen.add(r[0]); } });
  for(const k in store) {
    if(!gramParse(k)) continue;
    const e = gramEntry(k, store[k], now); if(!e.reps) continue;
    if(srsIsIntraday(e)) (e.due <= now ? out.learnNow : out.learnLater).push(e);
    else if(srsIsDue(e)) due.push(e);
  }
  let room = Math.max(0, cap - seen.size);
  due.sort((a, b) => a.due - b.due);
  out.reviews = due.slice(0, room); out.waiting = due.length - out.reviews.length; room -= out.reviews.length;
  let n = Math.min(room, Math.max(0, GRAM_NEW_MAX - intro.size));
  for(const k of gramOrder()) { if(n <= 0) break; if(store[k] && store[k].reps) continue; out.news.push(gramEntry(k, null, now)); n--; }
  return out;
}

// La phrase demandée cette fois-ci : on change de phrase à chaque réussite
function gramPrompt(key, rec) {
  const { rule, i } = gramParse(key), s = rule.s[i * GRAM_PER_CARD + ((rec && rec.p) || 0) % GRAM_PER_CARD];
  const answers = Array.isArray(s[1]) ? s[1] : [s[1]];
  return { rule, text: s[0], answers, fr: s[2], hint: s[3] };
}
function gramFill(p) { const a = p.answers[0]; return p.text.replace(a.startsWith('\'') ? ' ___' : '___', a); }

// ── Correction ── contractions développées, apostrophes courbes, majuscules et ponctuation ignorées
function gramNorm(s) {
  return ' ' + String(s).toLowerCase().replace(/[’‘`´]/g, '\'').replace(/[.,;:!?«»"“”]/g, ' ')
    .replace(/\bwon't\b/g, 'will not').replace(/\bcan't\b|\bcannot\b/g, 'can not').replace(/n't\b/g, ' not')
    .replace(/'ve\b/g, ' have').replace(/'ll\b/g, ' will').replace(/'m\b/g, ' am').replace(/'re\b/g, ' are').replace(/\s+/g, ' ').trim();
}
// Juste si la réponse est une de celles attendues ; on accepte aussi le mot d'avant le trou, ou la phrase entière
function gramJudge(typed, p) {
  const t = gramNorm(typed), [pre, post] = p.text.split('___'), before = pre.trim().split(/\s+/).pop() || '';
  return p.answers.some(a => {
    const glued = a.startsWith('\'');
    return [a, before + (glued ? '' : ' ') + a, (glued ? pre.trimEnd() : pre) + a + post].some(x => gramNorm(x) === t);
  }) ? 'ok' : 'ko';
}

// ── Affichage ──
function gramCardHTML(card, progHTML) {
  const p = srsState.gramPrompt = gramPrompt(card.key, gramLoad()[card.key]), parts = crsEsc(p.text).split('___');
  let badges = `<span class="fx-tag">🧩 Grammaire</span><span class="fx-tag">${p.rule.lv}</span>`;
  if(srsIsIntraday(card)) badges += '<span class="fx-tag">⏳ Apprentissage</span>';
  return `
    <div class="fx-chip">🇺🇸${badges}</div>
    <div class="fx-body conj-body">
      <div class="conj-sent gram-sent">${parts[0]}<span class="conj-gap" id="conj-gap">${'&nbsp;'.repeat(6)}</span>${parts[1] || ''}</div>
      <div class="conj-fr">${crsEsc(p.fr)}</div>
      <div class="gram-hint">${crsEsc(p.hint)}</div>
      <div class="conj-entry" id="conj-entry">
        <input type="text" id="conj-inp" class="conj-inp" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Complète la phrase" aria-label="Ta réponse">
        <button type="button" class="fx-fiche conj-check" onclick="gramCheck()">Vérifier</button>
      </div>
      <div class="conj-result" id="conj-result" style="display:none"></div>
    </div>
    ${progHTML}`;
}
function gramSpeak() { const p = srsState.gramPrompt; if(p) try { crsSpeak('en', gramFill(p)); } catch(e) {} }
function gramCheck() {
  const p = srsState.gramPrompt, inp = document.getElementById('conj-inp');
  if(!p || !inp || srsState.revealed) return;
  const typed = inp.value.trim(); if(!typed) { inp.focus(); return; }
  const good = gramJudge(typed, p) === 'ok', a = p.answers[0];
  srsState.revealed = true; srsState.conjGood = good;
  const gap = document.getElementById('conj-gap'); if(gap) { gap.textContent = a; gap.classList.add(good ? 'ok' : 'ko'); }
  document.getElementById('conj-entry').style.display = 'none';
  const res = document.getElementById('conj-result');
  res.innerHTML = `${good ? '<b class="ok">✅ Juste</b>' : `<b class="ko">❌ Il fallait « ${crsEsc(a)} »</b><span>Tu as écrit « ${crsEsc(typed)} ».</span>`}
    <div class="conj-why"><b>${crsEsc(p.rule.t)}</b><br>${crsEsc(p.rule.why)}</div>
    <div class="gram-trap"><s>${crsEsc(p.rule.trap[0])}</s><br>✓ ${crsEsc(p.rule.trap[1])}</div>
    <button type="button" class="fx-fiche" onclick="gramSpeak()">🔊 Écouter la phrase</button>`;
  res.style.display = 'block'; inp.blur();
  const top = document.querySelector('.srs-card.top'); if(top) top.classList.add('revealed');
  document.querySelectorAll('#srs-grade-area .srs-grade-good, #srs-grade-area .srs-grade-easy').forEach(b => { b.disabled = !good; });
  const ga = document.getElementById('srs-grade-area'); ga.style.display = 'block';
  try { ga.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch(e) {}
  try { haptic(good ? 'light' : 'error'); if(typeof SFX !== 'undefined' && SFX.sfxEnabled()) (good ? SFX.playCorrect : SFX.playWrong)(); } catch(e) {}
  gramSpeak();
}
function gramUpdateRow() {
  const row = document.getElementById('srs-gram-row'); if(!row) return;
  const on = srsState.lang === 'en' && !srsState.sessionFilter; row.style.display = on ? '' : 'none';
  if(on) document.getElementById('srs-gram-value').textContent = gramPerDay();
}
