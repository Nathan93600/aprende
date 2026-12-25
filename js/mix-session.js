// ¡Aprende! — js/mix-session.js : séance mixte « 15 min »
// Un seul bouton : l'espagnol d'abord, puis l'anglais, dans un temps donné. Le temps est partagé selon ce
// qu'il reste à faire dans chaque langue (au moins un quart chacune). Si une langue est finie plus tôt,
// l'autre récupère le temps restant. À la fin : un bilan de la séance.
const MIX_DEFAULT_MIN = 15;
const MIX_ORDER = ['es', 'en'];

function mixMinutes() { const v = parseInt(localStorage.getItem('mix_minutes'), 10); return isNaN(v) ? MIX_DEFAULT_MIN : v; }
function mixPlan(min) {
  const total = min * 60000, todo = {};
  MIX_ORDER.forEach(l => { todo[l] = typeof rrTodo === 'function' ? rrTodo(l).todo : 0; });
  const langs = MIX_ORDER.filter(l => todo[l] > 0);
  if(!langs.length) return null;
  if(langs.length === 1) return [{ lang: langs[0], ms: total }];
  let es = todo.es / (todo.es + todo.en); es = Math.min(0.75, Math.max(0.25, es));
  return [{ lang: 'es', ms: Math.round(total * es) }, { lang: 'en', ms: Math.round(total * (1 - es)) }];
}
function mixStart(min) {
  min = min || mixMinutes();
  const plan = mixPlan(min);
  if(!plan) { try { showToast('Rien à réviser pour l\'instant : tout est à jour !', 'correct-toast'); } catch(e) {} return; }
  try { crsCloseModal(); } catch(e) {}
  srsState.mix = { plan, idx: 0, start: Date.now(), langStart: Date.now(), total: min * 60000, counts: {} };
  openSRS(plan[0].lang);
  mixTick();
}
function mixLeftMs() { const m = srsState.mix; return m ? Math.max(0, m.total - (Date.now() - m.start)) : 0; }
function mixFmt(ms) { const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
// Appelé à chaque carte notée
function mixOnGrade(lang) { const m = srsState.mix; if(m) m.counts[lang] = (m.counts[lang] || 0) + 1; }
// Appelé à la fin de srsRefresh : faut-il passer à la langue suivante, ou terminer ?
function mixCheck() {
  const m = srsState.mix; if(!m) return;
  const now = Date.now();
  if(now - m.start > m.total + 10 * 60000) { srsState.mix = null; mixBanner(); return; }   // séance abandonnée
  const cur = m.plan[m.idx], empty = !srsState.typeFilter && (!srsState.queue || !srsState.queue.length);   // un type épuisé n'est pas une langue finie
  const timeUp = now - m.start >= m.total, langUp = now - m.langStart >= cur.ms;
  if(srsState.lang !== cur.lang) { mixBanner(); return; }
  if(timeUp || (empty && m.idx >= m.plan.length - 1)) return mixEnd(timeUp ? 'time' : 'done');
  if((empty || langUp) && m.idx < m.plan.length - 1) {
    m.idx++; m.langStart = now; m.plan[m.idx].ms = m.total - (now - m.start);
    const next = m.plan[m.idx].lang;
    try { showToast(next === 'en' ? '🇺🇸 On passe à l\'anglais' : '🇪🇸 On passe à l\'espagnol', 'correct-toast'); } catch(e) {}
    setTimeout(() => openSRS(next), 350);
    return;
  }
  mixBanner();
}
function mixEnd(why) {
  const m = srsState.mix; if(!m) return;
  srsState.mix = null; mixBanner();
  const min = Math.max(1, Math.round((Date.now() - m.start) / 60000)), n = l => m.counts[l] || 0, tot = n('es') + n('en');
  crsModal(`<div class="rr"><div class="cm-t">${why === 'time' ? '⏱️ Séance terminée' : '🎉 Tout est révisé !'}</div>
    <div class="mix-sum"><div><b>${min}</b><span>min</span></div><div><b>${n('es')}</b><span>🇪🇸 cartes</span></div><div><b>${n('en')}</b><span>🇺🇸 cartes</span></div></div>
    <p class="rr-txt">${tot ? `${tot} cartes en ${min} minute${min > 1 ? 's' : ''}. Les deux langues ont avancé aujourd'hui.` : 'Séance courte, mais c\'est fait.'}</p>
    <div class="rr-btns"><button class="gbtn" onclick="crsCloseModal()">Super</button><button class="rr-later" onclick="mixStart(5)">Encore 5 minutes</button></div></div>`);
}
function mixStop() { if(srsState.mix) mixEnd('time'); }
// Bandeau en haut de l'écran Révision : temps restant et langue en cours
let _mixTimer = null;
function mixBanner() {
  const el = document.getElementById('srs-mix'); if(!el) return;
  const m = srsState.mix;
  if(!m) { el.hidden = true; if(_mixTimer) { clearInterval(_mixTimer); _mixTimer = null; } return; }
  const steps = m.plan.map((p, i) => `<span class="${i === m.idx ? 'on' : i < m.idx ? 'done' : ''}">${p.lang === 'es' ? '🇪🇸' : '🇺🇸'}</span>`).join('<i>›</i>');
  el.innerHTML = `<b>⏱️ Séance mixte</b><span class="mix-steps">${steps}</span><span class="mix-left" id="mix-left">${mixFmt(mixLeftMs())}</span><button onclick="mixStop()">Arrêter</button>`;
  el.hidden = false;
}
function mixTick() {
  mixBanner();
  if(_mixTimer) clearInterval(_mixTimer);
  _mixTimer = setInterval(() => {
    if(!srsState.mix) { clearInterval(_mixTimer); _mixTimer = null; return; }
    const e = document.getElementById('mix-left'); if(e) e.textContent = mixFmt(mixLeftMs());
  }, 1000);
}
// Carte de l'accueil : la séance du jour et son partage prévu
function mixCardHTML() {
  try {
    const min = mixMinutes(), plan = mixPlan(min); if(!plan) return '';
    const parts = plan.map(p => `${p.lang === 'es' ? '🇪🇸' : '🇺🇸'} ${Math.round(p.ms / 60000)} min`).join(' · ');
    return `<button class="mix-card" onclick="mixStart()"><span class="mix-ic">⏱️</span><div><b>Séance mixte · ${min} min</b><small>${parts} · l'espagnol d'abord</small></div><span class="mix-go">▶</span></button>`;
  } catch(e) { return ''; }
}
function mixRenderCard() { const el = document.getElementById('mix-card'); if(el) el.innerHTML = mixCardHTML(); }
