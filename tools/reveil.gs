// ¡Aprende! — réveille l'envoi des rappels à chaque heure pile, de 8 h à 22 h (heure de Paris).
// À coller dans un projet script.google.com. La clé GitHub va dans Paramètres du projet → Propriétés du script, sous le nom CLE.
var DEPOT = 'Nathan93600/aprende-sauvegardes';

// À lancer une seule fois : programme le passage toutes les 5 minutes, puis vérifie la clé.
function installer() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('reveil').timeBased().everyMinutes(5).create();
  if (!envoyer()) throw new Error('GitHub n\'a pas répondu. Relance « installer » dans une minute.');
  console.log('✅ Tout est prêt : GitHub a répondu, les rappels partiront aux heures choisies dans l\'appli.');
}

function reveil() {
  var t = Utilities.formatDate(new Date(), 'Europe/Paris', 'yyyy-MM-dd H m').split(' '), heure = +t[1], minute = +t[2];
  if (heure < 8 || heure > 22 || minute > 45) return;
  var P = PropertiesService.getScriptProperties(), creneau = t[0] + ' ' + heure;
  if (P.getProperty('FAIT') === creneau) return;   // déjà réveillé pour cette heure
  if (envoyer()) P.setProperty('FAIT', creneau);   // sinon, nouvel essai dans 5 minutes
}

function envoyer() {
  var cle = PropertiesService.getScriptProperties().getProperty('CLE');
  if (!cle) throw new Error('Clé absente : ajoute la propriété CLE dans Paramètres du projet → Propriétés du script.');
  var r = UrlFetchApp.fetch('https://api.github.com/repos/' + DEPOT + '/actions/workflows/rappels.yml/dispatches', {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ ref: 'main' }), muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + cle.trim(), Accept: 'application/vnd.github+json' }
  }), code = r.getResponseCode();
  if (code === 401 || code === 403 || code === 404) throw new Error('GitHub refuse la clé (code ' + code + ') : elle est expirée, ou il lui manque le dépôt aprende-sauvegardes ou le droit « Actions : Read and write ».');
  return code >= 200 && code < 300;
}
