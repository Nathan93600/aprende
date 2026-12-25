// ¡Aprende! — js/day.js : la journée commence à 4 h du matin (comme Anki)
// Une séance à 1 h du matin compte pour la veille : série, quotas, cartes du jour, quêtes, bilans.
// Tout calcul de « jour » dans l'appli passe par ces fonctions, jamais par minuit.
const DAY_START_H = 4;
// Début (4 h) de la journée qui contient t ; les changements d'heure sont pris en compte
function dayStart(t) {
  const d = new Date(t == null ? Date.now() : t), back = d.getHours() < DAY_START_H ? 1 : 0;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, DAY_START_H).getTime();
}
// Début de la journée située n jours plus loin (n peut être négatif)
function dayAdd(start, n) { const d = new Date(start); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, DAY_START_H).getTime(); }
function dayEnd(t) { return dayAdd(dayStart(t), 1) - 1; }
// « 2026-12-25 » : le nom de la journée
function dayKeyOf(t) { const d = new Date(dayStart(t)); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
// Nombre de journées entre deux instants
function dayDiff(a, b) { const u = t => { const d = new Date(dayStart(t)); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); }; return Math.round((u(b) - u(a)) / 864e5); }
