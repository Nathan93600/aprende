// ¡Aprende! — js/lang.js : Langue courante et choix de langue
// ═══════════════════════════════════════════════
// LANGUE
// ═══════════════════════════════════════════════
let currentLang = 'es';

function selectLang(lang) {
  currentLang = lang;
  updateSidebarLang(lang);
  if(lang === 'es') {
    updateHomeStats();
    showScreen('home');
  } else if(lang === 'ln') {
    updateLNStats();
    showScreen('home-ln');
  } else if(lang === 'en') {
    updateENStats();
    updateNativeBests();
    updatePronBadge();
    if(typeof oralTextsBadge === 'function') oralTextsBadge();
    showScreen('home-en');
  }
}

// Version ordinateur (js/desktop.js) : menu, compteurs et profil à jour
function updateSidebarLang() { if(typeof dkPaint === 'function') dkPaint(); }
function updateSidebarBadges() { if(typeof dkPaint === 'function') dkPaint(); }
