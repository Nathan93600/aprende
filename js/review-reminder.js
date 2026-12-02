// ¡Aprende! — js/review-reminder.js : rappel à l'ouverture de l'appli
// À chaque ouverture (et au retour dans l'appli après 20 min d'absence), une fenêtre rappelle
// les cartes d'espagnol et d'anglais qu'il reste à réviser aujourd'hui. Espagnol en premier.
// « Plus aujourd'hui » coupe le rappel jusqu'au lendemain.

const RR_LANGS = ['es', 'en'];
const RR_AWAY_MS = 20 * 60 * 1000;

function rrToday() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }

// Cartes encore à faire aujourd'hui pour une langue, sans toucher à la séance en cours
function rrTodo(lang) {
  const data = srsLoad(), start = srsStartOfToday(), log = srsRevlogLoad();
  const pref = lang + ':', isLang = k => k.startsWith(pref) || (lang === 'es' && k.startsWith('conj:'));
  let due = 0, news = 0, overdue = 0;
  for(const k in data) {
    const c = data[k]; if(!c || c.lang !== lang) continue;
    if(!c.reps) news++;
    else if(srsIsIntraday(c) ? c.due <= Date.now() : srsIsDue(c)) { due++; if(!srsIsIntraday(c) && c.due < start) overdue++; }
  }
  const doneToday = log.filter(r => r[1] >= start && isLang(r[0])).length;
  let last = 0; for(let i = log.length - 1; i >= 0; i--) { if(isLang(log[i][0])) { last = log[i][1]; break; } }
  const catchup = typeof srsCatchupActive === 'function' && srsCatchupActive(lang, overdue);
  if(catchup) due = Math.min(due, Math.max(0, SRS_CATCHUP.perDay - srsReviewedToday(lang)));
  const newLeft = catchup ? 0 : Math.min(news, Math.max(0, srsNewPerDay(lang) - srsIntroducedToday(lang)));
  const daysAway = last ? Math.floor((start - new Date(new Date(last).getFullYear(), new Date(last).getMonth(), new Date(last).getDate()).getTime()) / 864e5) : null;
  return { lang, due, newLeft, todo: due + newLeft, doneToday, daysAway, catchup };
}

function rrMessages() {
  const NAME = { es: "l'espagnol", en: "l'anglais" }, FLAG = { es: '🇪🇸', en: '🇬🇧' };
  const out = [];
  RR_LANGS.forEach(lang => {
    const t = rrTodo(lang); if(!t.todo) return;
    const n = `<strong>${t.todo}</strong> carte${t.todo > 1 ? 's' : ''}`;
    let txt;
    if(!t.doneToday && t.daysAway >= 2) txt = `Ça fait <strong>${t.daysAway} jours</strong> que tu n'as pas révisé ${NAME[lang]}. ${n} t'attendent.`;
    else if(!t.doneToday) txt = `Tu n'as pas encore révisé ${NAME[lang]} aujourd'hui : ${n} t'attendent.`;
    else txt = `Il te reste ${n} de ${NAME[lang].replace("l'", '')} pour finir la journée.`;
    if(t.catchup) txt += ` <span class="rr-note">Mode rattrapage : les plus oubliées d'abord.</span>`;
    out.push({ lang, flag: FLAG[lang], txt, urgent: !t.doneToday });
  });
  // Oral : pas de vocal Gemini depuis 7 jours (seulement si tu as déjà envoyé au moins un rapport)
  try {
    const since = typeof orDaysSinceLast === 'function' ? orDaysSinceLast('en') : null;
    if(since !== null && since >= 7) out.push({ lang: 'oral', flag: '🎙️', txt: `Pas de vocal Gemini depuis <strong>${since} jours</strong>. C'est ton meilleur repère pour le C1 : 2 minutes suffisent.`, urgent: since >= 10 });
  } catch(e) {}
  return out;
}

function rrShow(force) {
  try {
    if(!force && localStorage.getItem('rr_snooze') === rrToday()) return false;
    const srs = document.getElementById('screen-srs');
    if(!force && srs && srs.classList.contains('active')) return false;
    const modal = document.getElementById('crs-modal');
    if(modal && modal.classList.contains('show')) { if(!force) setTimeout(() => rrShow(), 4000); return false; }   // une autre fenêtre est ouverte : on attend
    const msgs = rrMessages(); if(!msgs.length) return false;
    const title = msgs.every(m => m.lang === 'oral') ? '🎙️ Et l\'oral ?' : msgs.some(m => m.urgent) ? '⏰ Tes révisions du jour' : '💪 Presque fini !';
    crsModal(`<div class="rr">
      <div class="cm-t">${title}</div>
      ${msgs.map(m => `<div class="rr-line${m.urgent ? ' urgent' : ''}"><span class="rr-flag">${m.flag}</span><div>${m.txt}</div></div>`).join('')}
      <div class="rr-btns">
        ${msgs.filter(m => m.lang === 'es' || m.lang === 'en').length >= 2 && typeof mixStart === 'function' ? `<button class="gbtn mix-btn" onclick="mixStart()">⏱️ Séance mixte ${mixMinutes()} min (🇪🇸 puis 🇺🇸)</button>` : ''}
        ${msgs.map(m => m.lang === 'oral' ? `<button class="gbtn" onclick="crsCloseModal();setTimeout(c1GeminiMenu, 200)">🎙️ Préparer un vocal</button>` : `<button class="gbtn" onclick="crsCloseModal();openSRS('${m.lang}')">${m.flag} Réviser ${m.lang === 'es' ? "l'espagnol" : "l'anglais"}</button>`).join('')}
        <button class="rr-later" onclick="crsCloseModal()">Plus tard</button>
        <button class="rr-later" onclick="try{localStorage.setItem('rr_snooze', rrToday())}catch(e){};crsCloseModal()">Plus aujourd'hui</button>
      </div></div>`);
    return true;
  } catch(e) { console.warn('[Aprende] rappel de révision', e); return false; }
}

// Ouverture de l'appli, puis retour après une absence
let _rrHiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if(document.hidden) { _rrHiddenAt = Date.now(); return; }
  if(_rrHiddenAt && Date.now() - _rrHiddenAt >= RR_AWAY_MS) setTimeout(() => rrShow(), 600);
});
