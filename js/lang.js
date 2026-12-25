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

// Highlight active language in the sidebar
function updateSidebarLang(lang) {
  document.querySelectorAll('.ds-lang-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.lang === lang);
  });
}

// Update SRS due badges in the sidebar (called by updateSRSDueBadges)
function updateSidebarBadges() {
  const counts = { es: srsDueCount('es'), ln: srsDueCount('ln'), en: srsDueCount('en') };
  ['es','ln','en'].forEach(l => {
    const badge = document.getElementById('ds-badge-' + l);
    if(!badge) return;
    if(counts[l] > 0) { badge.textContent = counts[l]; badge.classList.add('visible'); }
    else badge.classList.remove('visible');
  });
  // Grammar rules badge
  if(typeof grammarSrsDueCount === 'function') {
    const gBadge = document.getElementById('ds-grammar-badge');
    if(gBadge) {
      const n = grammarSrsDueCount();
      if(n > 0) { gBadge.textContent = n; gBadge.style.display = 'inline-block'; }
      else gBadge.style.display = 'none';
    }
  }
}
