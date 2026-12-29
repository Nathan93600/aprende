# ¡Aprende! — Documentation technique

Ce document décrit le code, les formats de données et les outils. Pour ce que fait l'appli écran
par écran, voir [FONCTIONNEL.md](FONCTIONNEL.md). Pour l'adapter à un autre apprenant ou à d'autres
langues, voir [PERSONNALISER.md](PERSONNALISER.md).

---

## 1. Principes

- **Application statique** : HTML, CSS et JavaScript sans framework ni étape de compilation.
  Elle se sert telle quelle (GitHub Pages, ou n'importe quel serveur de fichiers).
- **Aucune IA à l'exécution** : tout le contenu (mots, exemples, fiches, leçons, histoires, voix)
  est produit à l'avance, pendant le « génère » hebdomadaire, puis poussé dans le dépôt.
  *Exception héritée* : quelques anciennes fonctions de `js/` appellent encore l'API Anthropic
  (`loadConjugation`, `getAITip`, `startTD`, `getTDExplanation`, `generateStory`, `generateMnemonic`).
  Elles n'ont pas de clé et échouent sans bloquer l'appli. Ne pas s'en servir pour du nouveau contenu.
- **Données de l'apprenant dans le navigateur** (`localStorage`), exportables dans un fichier JSON.
- **PWA** : installable sur téléphone, fonctionne hors connexion (sauf les voix, lues en ligne).

---

## 2. Arborescence

```
index.html              tous les écrans (un <div class="screen"> par écran) et l'ordre de chargement des scripts
style.css               styles ; thème sombre d'origine + thème « pop » (fin de fichier, body.pop)
js/                     la logique, découpée par domaine (26 fichiers, chargés dans l'ordre de index.html) :
  store-z.js              compression transparente des grosses clés de localStorage (chargé en premier)
  revlog.js               historique des révisions au format compact, place utilisée, stockage plein
  gh-backup.js            sauvegarde automatique dans un dépôt GitHub privé
  rappels.js              rappels de révision par notification, une par langue ; envoi : tools/rappels.js
  drapeaux.js             drapeaux sous Windows, qui n'en a pas (fonts/drapeaux.woff2, chargée seulement là)
  fusion.js               réunit la progression de plusieurs appareils, par le même dépôt
  desktop.js              version ordinateur (1024 px ou plus) : fenêtre, menu, recherche, accueil, profil ; styles dans desktop.css
  recorder.js             s'enregistrer et se comparer à la voix (écran Prononciation)
  lang.js                 langue courante
  data-es.js, data-en.js, data-ln.js   paquets de mots (VOCAB, ENGLISH, LINGALA)
  en-oral.js              anglais oral : niveaux, prononciation, accent
  core.js                 état, navigation (showScreen), utilitaires
  games-basic.js, games-memory.js, games-words.js, sessions.js   les jeux
  conjugation.js, conj-trainer.js      conjugaison espagnole (base CONJ_DB, jeux)
  conj-cards.js           cartes de conjugaison dans Réviser, temps calculés, phrases à déclencheur (CONJ_SENT)
  conj-sentences.js       suite de CONJ_SENT : une phrase par carte, au format compact
  journal.js              journal des mots (JOURNAL_SESSIONS) et règles de grammaire
  backup.js               sauvegarde / restauration, bouton « génère »
  srs.js                  révision espacée FSRS-6, écran Réviser, planning, fiches
  stats.js                statistiques
  course.js               parcours, moteur de leçons, thèmes clair / sombre / fond d'écran
  rpg.js, features.js, fx.js, sfx.js   héros, objectifs, badges, effets, sons
  stories.js              histoires (STORIES)
  settings.js             réglages et notifications
  plan-c1.js              programme C1 (rappels de l'accueil)
  extra-cards.js          cartes en plus dans Réviser : production et écoute (paquet extra_srs)
  leech.js                atelier des cartes difficiles (entraînement libre)
  oral-reports.js         import des rapports d'oral (Gemini, ChatGPT) vers les mots en attente
  pending.js              mots notés dans l'appli (« + mot »), en attente du génère
  init.js                 démarrage (initApp)
tests/run.js            tests automatiques (voir §10)
courses/es.js, en.js, ln.js     cours structurés (sections, unités, mots, mini-grammaire)
courses/feedback*.js    fiches de mots (variantes, pièges, astuce) + bilan de la semaine (CRS_WEEK)
audio/manifest.js       index des voix : texte → fichier
audio/en/*.mp3, audio/es/*.mp3  voix pré-enregistrées
sw.js                   service worker (cache hors connexion)
manifest.json           manifeste PWA (nom, icône, couleurs)
tools/                  scripts de génération des voix (lancés hors de l'appli)
es.js, en.js, ln.js     (racine) anciennes versions des cours, plus chargées : ignorer
```

Ordre de chargement (fin de `index.html`) : `js/store-z.js` →
`courses/*.js` → `courses/feedback*.js` → `audio/manifest.js` → `js/*.js` (dans l'ordre listé dans `index.html`).

Les fichiers de `js/` sont des scripts classiques qui partagent la même portée globale (pas de
`import`). L'ordre compte : une constante doit être déclarée avant le fichier qui s'en sert au
chargement. Tout nouveau fichier doit être ajouté **à la fois** dans `index.html` et dans la liste
du cache de `sw.js`.

---

## 3. Premier lancement et mises à jour

Il n'y a rien à régler : un nouvel appareil démarre avec toutes les cartes à l'état « nouvelle ». Pour reprendre une progression :
Réglages → Données → Activer (GitHub) ou Importer (fichier).

**Version ordinateur** : à partir de 1024 px, `dkApply()` pose `body.dk` et construit la fenêtre (`#dk-rail` langues, `#dk-nav` menu,
`#dk-search`, `#dk-panel` profil). Chaque `.screen` devient la zone centrale et défile seule : `window.scrollTo` y est redirigé.
Pour un nouvel écran, l'ajouter à `DK_NAV` ou `DK_MORE`, et à `DK_HOME_SCREENS` s'il garde la recherche et le profil.
Réglage `desktop_off`. `desktop.css` ne contient que la mise en page ; couleurs et contours viennent de `style.css`.

Le service worker installe une nouvelle version en arrière-plan. Quand elle prend la main (`controllerchange`), `majShow()`
affiche le bandeau « Nouvelle version » ; une appli restée ouverte revérifie au plus toutes les 30 min (`js/settings.js`).

---

## 4. Stockage et sauvegarde

Tout est sur l'appareil, dans `localStorage` : aucun compte, aucune donnée envoyée, sauf la sauvegarde GitHub si on l'active.
Chaque navigateur, et l'appli installée sur l'écran d'accueil, a sa propre progression. L'ancienne synchronisation Firebase
(connexion Google) a été retirée le 27/12/2026.

### Principales clés de `localStorage`

| Clé | Contenu |
|---|---|
| `srs_data` | cartes de révision, objet `{"<lang>:<mot>": carte}` (voir §6) |
| `srs_revlog_z` | historique des révisions, format compact (`js/revlog.js`, environ 10 caractères par révision). Toujours passer par `srsRevlogLoad()` / `srsRevlogSave()` |
| `srs_revlog` | le même en JSON `[clé, horodatage, note 0-3, type 0-3, intervalle, durée ms]` : ancien format, et celui des sauvegardes. S'il réapparaît, il est réuni sans doublon |
| `srs_revlog_illisible` | texte d'un historique abîmé, mis de côté pour être réparé |
| `gh_backup`, `gh_backup_etat` | dépôt et clé de la sauvegarde GitHub, dernier envoi ou erreur. Propres à l'appareil : jamais exportés |
| `rappels` | rappels de révision sur cet appareil : heures et interrupteur par langue, abonnement, clé. Jamais exporté |
| `fusion` | état de la fusion sur cet appareil : son identifiant, les fichiers déjà lus, la part de chaque appareil dans l'XP, les dates des réglages, les suppressions, les annulations |
| `srs_new_per_day` | nombre de nouvelles cartes par jour |
| `es_xp`, `en_xp`, `ln_xp`, `score`, `streak` | XP par langue, score, série de jours |
| `es_mastered`, `en_mastered`, `ln_mastered`, `mastered` | mots maîtrisés dans les jeux |
| `crs_prog`, `crs_resume`, `crs_added` | progression dans les cours |
| `pron_srs`, `grammar_srs` | révision de la prononciation (anglais) et des règles de grammaire |
| `srs_new_per_day_<langue>` | limite de nouvelles cartes par jour, propre à chaque langue (`srs_new_per_day` = ancienne limite commune, valeur de départ) |
| `extra_srs`, `xc_<prod|ecoute>_per_day_<langue>` | cartes en plus (`prod:en:mot`, `ecoute:en:mot`) et leur limite par jour |
| `oral_reports` | rapports d'oral importés : `[{d, src, lang, theme, level, priority, n, added, raw}]` (60 derniers) |
| `c1_log` | programme C1 : tâches cochées par jour |
| `pending_words` | mots notés avec « + mot » : `[{w, l, c, t}]`, `l` = `es`, `en`, `ln` ou `fr` (à traduire vers les deux) |
| `conj_srs`, `conj_per_day`, `conj_ustedes` | cartes de conjugaison espagnole (`conj:verbe|temps`), leur limite par jour, et le choix vosotros / ustedes |
| `rpg` | héros, or, inventaire, quêtes |
| `genere_sent` | semaine du dernier envoi « génère » |
| `aprende_sfx`, `aprende_vibe`, `aprende_notif` | réglages sons, vibrations, notifications |

### Sauvegarde

- **GitHub** (`js/gh-backup.js`) : `ghTick()` envoie `buildProgressExport()` par l'API « contents » s'il y a du nouveau,
  toutes les 30 min au plus (10 min quand on quitte l'appli), dans `<appareil>/AAAA-MM-JJ.json`. Garde-fous : dépôt privé
  obligatoire, clé limitée (`github_pat_`), taille vérifiée après envoi, rien n'est écrasé si l'historique a perdu plus de 10 %,
  copie `avant-restauration-…` avant toute restauration, échec de plus de 2 jours signalé au démarrage.
- **Fusion** (`js/fusion.js`) : chaque appareil écrit seulement chez lui, `fusion/<appareil>/AAAA-MM/JJ.json` (gzip en base64 dans du JSON),
  et lit les autres. Le fichier du jour contient ce qui a été fait depuis l'envoi précédent : cartes touchées avec leurs révisions des 45
  derniers jours, annulations, rapports, et un `etat` (compteurs, réglages, parcours, mots en attente, héros). Chaque règle peut être rejouée sans
  effet : une réponse perdue ou un fichier relu ne compte rien deux fois. `fuCard()` réunit une carte (si les deux appareils l'ont révisée, on
  rejoue les révisions manquantes sur l'état le plus ancien) ; `fuApply()` calcule tout, contrôle que rien ne manque, puis enregistre.
  Rythme (`fuTick`) : à l'ouverture, au retour dans l'appli, en la quittant, puis lecture toutes les 4 min et envoi toutes les 2 min au plus.
  À la première réunion, on part de la dernière sauvegarde complète de chaque appareil. Restaurer ou importer met la fusion en pause ici.
  **Une nouvelle donnée à garder** doit être ajoutée à `buildProgressExport`/`importData` **et** à la fusion : `FU_RAW` (réglage), `FU_SETS`
  (liste qui ne fait que grandir), `fuCounters` (compteur) ou `FU_STORES` (paquet de cartes). Une carte modifiée sans être révisée doit porter `lm`.
- **Rappels** (`js/rappels.js`, `tools/rappels.js`) : iOS ne laisse pas une page web programmer une notification, il faut un serveur. C'est le dépôt privé
  des sauvegardes : GitHub Actions y lance `tools/rappels.js` (lu dans ce dépôt-ci) trois fois par heure en journée (GitHub saute une partie des passages prévus) et à chaque changement de `rappels/`.
  L'appli écrit les cartes restantes par langue en tête de ses fichiers de fusion (`rap`, six jours d'avance, même calcul que Réviser) et dépose
  `rappels/<appareil>.json` : abonnement du navigateur, heures par langue, et une paire de clés créée par l'appareil, qui ne sert qu'à lui envoyer ces
  notifications. `rappels/envoye.json` retient ce qui est parti. Aucune dépendance ; chiffrement RFC 8291, vérifié avec l'exemple officiel.
  Tâche à créer une fois dans le dépôt privé : `.github/workflows/rappels.yml`, copie de `tools/rappels.yml`. Au plus 1 500 minutes Actions par mois (2 000 gratuites). GitHub ne respecte pas ces horaires (aucun des 24 passages prévus le matin du 29/12) :
  `tools/reveil.gs`, collé dans un projet Google Apps Script de Natha, lance donc la tâche à chaque heure pile de 8 h à 22 h (`workflow_dispatch`), avec une clé
  GitHub limitée au droit Actions, rangée dans les propriétés du script. Pour voir ce qui est parti : onglet Actions du dépôt privé.
- **Compression** (`js/store-z.js`) : `srs_data`, `oral_reports`, `extra_srs` et `crs_added` sont rangés sous `clé~z`.
  `localStorage.getItem('srs_data')` rend le texte normal : rien à changer dans le code. `clé~illisible` et `clé~autre` gardent un
  texte abîmé ou une deuxième version, jamais effacés tout seuls.
- Limite de Safari : environ 2,5 millions de caractères. `storeBoot()` prévient à 80 %, `storeFail()` si un enregistrement échoue.

`exportProgress()` écrit un fichier `aprende-progres-AAAA-MM-JJ.json` (format `version: 2`) avec la
progression : révisions, historique, XP, mots maîtrisés, cours, RPG, prononciation, grammaire ;
la restauration le relit (les réglages sons et notifications n'en font pas partie). Le même fichier sert au « génère » (§9).

---

## 5. Contenu : formats de données

Trois langues, codées `es`, `en`, `ln`. Le français est la langue de l'interface et des traductions.

### 5.1 Paquets de mots (dans `js/data-es.js`, `js/data-en.js`, `js/data-ln.js`)

| Constante | Langue | Format d'une carte |
|---|---|---|
| `VOCAB` (dédoublonné dans `DATA`) | espagnol | `{es, fr}` |
| `ENGLISH` | anglais | `{en, fr, lvl, c1, c2, say}` : niveau B2/C1/C2, équivalents C1 et C2, phrase d'exemple |
| `LINGALA` | lingala | `{ln, fr, ex_ln, ex_fr}` |

Exemples complémentaires : `ES_EXAMPLES` (`{"mot": [exemple, traduction]}`), `LN_EXTRA_EXAMPLES`
(même forme), `EN_LEVELS` (`{"mot": "C1"}`). `getDeckForLang(lang)` renvoie le paquet d'une langue.
Si un paquet est vide (copie repartie de zéro), `deckFromCourse()` le remplit au chargement avec les
mots des cours de la langue, pour que les jeux aient toujours des cartes.

### 5.2 Journal (`JOURNAL_SESSIONS`, dans `js/journal.js`)

Une entrée par session de mots notés :

```js
{ date: "8 nov. 2026", label: "Sport · Justice · Quotidien",
  es: [["mot", "traduction", "exemple", "traduction de l'exemple"], …],
  en: [[…]], ln: [[…]],
  alertes: [ … ] }        // points de grammaire relevés (optionnel)
```

(`mots` est l'ancien nom de la liste espagnole.) Les mots du journal entrent automatiquement dans la révision.

### 5.3 Cours (`courses/<lang>.js`)

```js
const COURSE_ES = {
  sections: [["A1", "Les bases", "description"], …, ["Perso", "Sur mesure", "description", "top"]],
  units: [{
    e: "🏘️", t: "Titre de l'unité", s: 4,          // emoji, titre, index de la section
    free: true,                                      // optionnel : unité en accès libre
    g: { t: "Règle", tip: "Explication",            // mini-grammaire du guide
         q: [["Phrase à ___", ["bonne", "fausse", "fausse"], 0, "explication"], …] },
    w: [["mot", "traduction", "exemple", "traduction", 0], …]   // 5e champ : 1 = exemple à faire valider
  }, …]
};
```

`COURSES = { es: COURSE_ES, ln: COURSE_LN, en: COURSE_EN }`. La section marquée `"top"` (« Perso »)
s'affiche en tête : c'est là que vont les unités thématiques de chaque « génère ».
Chaque unité a 6 nœuds (`CRS_NODES`) : 3 leçons, révision, boss, coffre. Les leçons sont générées
à l'exécution à partir de `w` et `g` (QCM, trous, association, traduction libre, écoute).

### 5.4 Fiches de mots (`courses/feedback*.js`)

`courses/feedback.js` déclare `CRS_FB = { es: {}, ln: {}, en: {} }` et `CRS_WEEK` (bilan de la semaine) ;
les autres fichiers complètent avec `Object.assign(CRS_FB.<lang>, { … })`.
`courses/feedback_tips.js`, chargé en dernier, ajoute l'astuce `tip` aux fiches qui n'en ont pas, sans
toucher au reste. Le test `fiches` vérifie que chaque fiche a son astuce.

```js
"mot": {
  reg: "es",                                   // espagnol : es (Espagne) · latam · gen (partout)
                                               // lingala  : kin (Kinshasa) · std (standard) · check (à vérifier)
  alt: [["variante acceptée", "nuance"], …],   // comptée juste en traduction libre
  err: [["erreur typique", "explication"], …], // comptée fausse avec l'explication ; préfixe * = détectée partout
  tip: "astuce pour retenir"
}
```

`ficheFind(lang, mot)` retrouve la fiche (tolère casse, articles, `sb/sth`, formes « a / b »).
**Règle : tout mot révisable doit avoir une fiche.**

### 5.5 Histoires (`STORIES`, dans `js/stories.js`)

```js
STORIES.es = [{ id, title, desc, level, chars: { T: ['🧑', 'Tú'], L: ['👩', 'Lucía'] },
  steps: [
    { type: 'line', who: 'L', text, tr },
    { type: 'choice', who: 'T', prompt, opts: [{ text, tr, best: true, note, then: [steps] },
                                               { text, tr, ok: false, note, then: [...] }, …] },
    { type: 'q', prompt, opts: [...], ans: 1 }
  ] }]
```

À la génération des voix, celle d'un personnage (homme ou femme) se déduit de son emoji.

### 5.6 Anglais oral (dans `js/en-oral.js`)

`PRON_DATA` (`{"mot": [phrase, phonétique à la française, API, astuce]}`), `PRON_LESSONS`
(leçons d'accent), `NAT_C1`, `NAT_DELATIN`, `NAT_CONNECTED`, `NAT_REACT`, `NAT_STRESS` (jeux « natif »).

---

## 6. Révision espacée (FSRS-6)

- Une carte par mot et par langue, clé `"<lang>:<mot>"` dans `srs_data`.
- `srsNextState(carte, note, graine, maintenant)` calcule l'état suivant (fonction pure).
  Paramètres : `FSRS_W`, rétention visée 0,9.
- Au démarrage (`initApp`) : `srsMigrateAllToFsrs()` → `srsMigrateKeys()` (renomme les clés quand un mot
  change d'orthographe) → `srsAutoEnqueueNew()` (crée une carte « nouvelle » pour chaque mot du paquet,
  du journal et des cours qui n'en a pas) → `srsRepairFromRevlog()` (reconstruit une carte depuis
  l'historique si besoin).
- Limite de nouvelles cartes : nombre d'entrées de type 0 du jour dans `srs_revlog`.

**Conséquence importante** : renommer un mot dans les données crée une nouvelle carte. Corriger une
orthographe est sans danger (la migration suit la casse), changer le mot lui-même repart de zéro.

### Cartes en plus : production et écoute (`js/extra-cards.js`)

- Elles s'ajoutent aux cartes de base, sans les remplacer. Paquet à part `extra_srs`, clés
  `prod:<langue>:<mot>` et `ecoute:<langue>:<mot>`, même FSRS et même historique que le reste.
- `xcQueue(lang)` est mêlée à la file par `srsBuildQueue`. Une carte en plus n'est créée que si la carte
  de base est bien connue (intervalle ≥ 7 jours pour la production, ≥ 4 pour l'écoute), 4 nouvelles par
  type et par jour au plus, et jamais le jour où la carte de base (ou l'autre carte en plus du même mot)
  est révisée.
- Production : le français est affiché, on tape le mot ou on le dit puis on révèle. `xcJudgeWord` accepte
  l'article ou « to » en moins, une variante « a / b », une lettre d'écart ; en espagnol l'accent compte.
- Écoute (espagnol, anglais) : `xcListen` choisit la phrase d'exemple si elle a une voix enregistrée, sinon
  le mot. Un mot sans voix n'a pas de carte d'écoute.
- Réponse fausse : seulement « Encore » ou « Difficile ». Révélée sans rien taper : on se note soi-même.

### Atelier des cartes difficiles (`js/leech.js`)

`lzList(lang)` : sangsues, puis cartes oubliées au moins 2 fois. L'atelier montre l'astuce, le mot et les
pièges, puis teste (8 cartes). Il ne modifie ni `srs_data` ni `srs_revlog`.

### Rapports d'oral (`js/oral-reports.js`)

`C1_PLAN.reportFormat` fixe le format du rapport (bloc `=== RAPPORT APRENDE ===`, sections `ERREURS:`,
`A DIRE PLUTOT:`, `MOTS FRANCAIS:`, `VOCABULAIRE:`, `PRONONCIATION:`…). Deux consignes le contiennent :
`audioPrompt`, `freePrompt` et `readPrompt` (Gemini, envoyées avec un enregistrement : thème de la semaine,
vocal libre, lecture d'un texte) et `chatPrompt` (ChatGPT, conversation ; on écrit
RAPPORT à la fin). `orParse` lit le rapport collé, tolère le texte autour et le gras ; les éléments cochés
partent dans `pending_words`, le rapport dans `oral_reports`, et la conversation du jour est cochée.

### Conjugaison espagnole (`js/conj-cards.js`)

- Une carte = un verbe + un temps, clé `conj:tener|preterito`, rangée dans `conj_srs` (jamais dans
  `srs_data`). Même algorithme FSRS, même historique (`srs_revlog`, clé préfixée `conj:`).
- `srsBuildQueue('es')` y mêle les cartes renvoyées par `conjQueue()` : au plus `conj_per_day`
  cartes par jour (révisions d'abord), dont au plus `CONJ_NEW_MAX` nouvelles.
- La carte se tape. `conjJudge()` exige les accents (`hablo` ≠ `habló`) ; une réponse fausse ne peut
  être notée que « Encore » ou « Difficile ». À chaque réussite, la personne demandée change (`p`).
- Neuf temps. Six sont écrits à la main dans `CONJ_DB` (`CONJ_BASE_TENSES`) ; `conjDerive()` en calcule
  trois au chargement : `perfecto` (haber + participe, irréguliers dans `CONJ_PART`), `subj_imperfecto`
  (à partir de « ellos » au prétérit : dijeron → dijera) et `imperativo` (tú, usted, nosotros, vosotros,
  ustedes ; pas de « yo », donc `null` au rang 0 ; verbes sans ordre naturel dans `CONJ_NO_IMP`).
  Ajouter un verbe = ses six temps de base, plus son participe ou son impératif « tú » s'ils sont irréguliers.
- `CONJ_SENT` : phrases à déclencheur `[verbe, temps, personne, phrase avec ___, traduction, déclencheur]`,
  plus une réponse écrite à la main en 7ᵉ position pour l'impératif avec pronoms (`dámelo`). Sinon la forme
  attendue vient de `CONJ_DB` (`conjAnswer`). Les 148 premières sont dans `conj-cards.js`, la suite dans
  `conj-sentences.js` (une ligne `verbe|personne|phrase|traduction|déclencheur`). On n'ajoute qu'à la fin :
  les leçons en cours repèrent une phrase par son rang. Le test `conjugaison` vérifie chaque phrase et
  que chaque carte en a au moins une.
- `conj_ustedes` = `1` : la 2ᵉ personne du pluriel (vosotros) n'est plus demandée (`conjPersonOk`).
- Leçons espagnoles : `conjLessonPicks(u, n)` ajoute 2 ou 3 exercices `{t:'conj', c}` limités aux
  temps déjà vus (`conjTensesForUnit`). Pour ajouter un verbe : une entrée dans `CONJ_DB` suffit.
- Une erreur en leçon (`crsMissToSrs`) avance la carte du mot au lendemain, sans toucher à sa
  mémoire, et met le verbe raté en tête des nouvelles cartes de conjugaison (`conjBump`).

---

## 7. Voix

- `audio/manifest.js` : `AUDIO_MAP = { en: { "texte": "id" }, es: { … } }`.
- Fichier : `audio/<lang>/<id>.mp3`, avec `id = sha1("<lang>:" + clé).slice(0, 10)` et
  `clé = texte sans les parenthèses`.
- Voix 0 = homme, 1 = femme : imposée par le personnage dans les histoires, sinon `int(id, 16) % 2`.
- `playRecorded()` joue l'enregistrement ; s'il manque, `speakEN()` / `crsSpeak()` utilisent la voix du
  téléphone (`speechSynthesis`). Le lingala n'a pas de voix (`CRS_META.ln.tts = null`).
- **S'enregistrer** (`js/recorder.js`) : `MediaRecorder`, puis lecture des deux voix par Web Audio, à la suite et au même volume.
  `recTrim()` retire les blancs pour comparer les durées. Rien n'est sauvegardé ni envoyé ; `recReset()` coupe le micro dès qu'on
  change de phrase ou d'écran. Le micro demande `audioSession` « auto », la lecture repasse en « ambient ».
- Voix par-dessus la musique : `voixMixApply()` déclare la page « ambient » (`navigator.audioSession`, iPhone et iOS 16.4
  ou plus) au chargement, pour ne pas mettre en pause les autres applis. Effet d'iOS : ces sons se taisent en mode
  silencieux. Réglage `voix_mix` (« 0 » = ancien comportement), propre à chaque appareil. `pronRecord()` repasse en
  « auto » le temps du micro.
- Les MP3 ne passent pas par le cache du service worker (Safari les demande par morceaux).

### Outils (`tools/`)

| Script | Rôle |
|---|---|
| `voix_google.py` | génère les voix anglaises et espagnoles avec Google Cloud Text-to-Speech (Chirp 3 HD : Puck, Aoede, Charon et Kore en anglais ; Achird, Aoede, Charon et Kore en espagnol). Sert de secours quand ElevenLabs n'a plus de crédits, et crée le zip. Lancé sur l'ordinateur de l'apprenant ; la clé est demandée au lancement. Lit `voix_textes.json`. |
| `voix_elevenlabs.py` | enregistre les textes nouveaux (`n:1`) avec les voix ElevenLabs sur mesure : 4 par langue (homme, femme, 2e homme, 2e femme). Vérifie les crédits avant de commencer, inscrit le nom de la voix Google équivalente dans `etat.json` pour que `voix_google.py` garde ces fichiers. Clé dans `cle_elevenlabs.txt` à côté du script, jamais dans le dépôt. |
| `lancer_voix.bat` (sur le PC, hors dépôt) | lance `voix_elevenlabs.py` puis `voix_google.py` et écrit tout dans `journal_voix.txt`. |
| `voix_textes.json` | liste des textes à enregistrer `{l, k, s, id, v}` ; `v` : 0 homme, 1 femme, 2 deuxième homme, 3 deuxième femme. Dans les histoires, la voix suit l'ordre des personnages de `chars` (1er homme = 0, 1re femme = 1, 2e homme = 2, 2e femme = 3). |
| `voix_lingala.py`, `voix_ln.json` | essai de voix lingala avec l'API Gemini (AI Studio). En pause : le quota gratuit est très faible. |
| `reveil.gs` | horloge des rappels, à coller dans Google Apps Script |
| `rappels.js`, `rappels.yml` | envoi des rappels de révision, et la tâche GitHub Actions à copier dans le dépôt privé (§4) |
| `reunir.js` | réunit les sauvegardes et fichiers de fusion de tous les appareils en un seul fichier, pour le « génère » : `node tools/reunir.js <copie du dépôt> <sortie.json>` |
| `genere.js` | outil du « génère » : doublons, vérifications, liste des voix, rangement des mp3, cache (§9) |
| `voix_gen.py` | ancienne génération locale (Piper + vérification Whisper) |
| `voix_test.py` | comparaison Google / ElevenLabs |

Ajouter des voix : générer les MP3 avec le même `id`, les copier dans `audio/<lang>/`, ajouter les
entrées dans `AUDIO_MAP`. Coût Google Chirp 3 HD : 1 million de caractères gratuits par mois.

---

## 8. Interface

- Un écran = un `<div class="screen" id="…">` ; `showScreen(id)` l'affiche.
- Accueil par langue : `home` (espagnol), `home-en`, `home-ln` ; `selectLang(lang)` choisit.
- Barre d'onglets (`#crs-tabbar`, `tabGo()`) : Parcours, Réviser, Jeux, Héros, Boutique, Réglages.
- Thèmes : classe `t-es`, `t-en`, `t-ln` sur `<body>` (`crsTheme`). Tout l'appli utilise le thème « pop »
  (`body.pop`, fin de `style.css`) : `--ink` pour les contours, les ombres et le texte sur couleur vive, `--tx` pour
  le texte courant, `--fx-paper` / `--fx-panel` / `--fx-field` pour les fonds, une palette par langue.
- Mode clair ou sombre : `body.dark`, réglage `aprende_theme` (`auto`, `light`, `dark` ; `auto` suit le système),
  appliqué par `fxApplyTheme()` et dès le chargement par un petit script dans `index.html` (pas de flash).
- Fonds d'écran : `#fx-wall` (fixe, sous tout le contenu), `img/wall-<langue>-light.jpg` (mode clair) et `img/wall-<langue>-dark.jpg` (mode sombre), pour `en`, `es` et `ln`, (clair) avec un voile de la
  couleur du thème ; réglage `aprende_wall` (`0` = désactivé). Pour une nouvelle langue : ajouter `img/wall-<lang>.jpg`
  et les deux règles `body.pop.wall.t-<lang> #fx-wall` (clair et sombre).

---

## 9. Le « génère » (cycle hebdomadaire)

1. L'apprenant note ses mots au fil de la semaine : dans l'appli (bouton **+ mot**, hors connexion,
   `js/pending.js`, liste `pending_words`) ou dans une conversation Claude.
2. Le vendredi, le bouton **génère** de l'appli exporte la sauvegarde (qui contient `pending_words`)
   et copie le mot « génère » : l'apprenant dépose le fichier dans la conversation Claude.
3. Claude trie la liste, puis produit et pousse dans le dépôt :
   - les cartes : paquet (`VOCAB` / `ENGLISH` / `LINGALA`) ou session de `JOURNAL_SESSIONS` ;
   - une ou plusieurs unités thématiques dans la section « Perso » de `courses/<lang>.js` ;
   - une fiche par nouveau mot (`courses/feedback_*.js`), astuce « Pour retenir » comprise ;
   - les exemples, les phrases de prononciation (`PRON_DATA`), une histoire (`STORIES`) qui réemploie les mots ;
   - le bilan `CRS_WEEK`, à partir des cartes les plus ratées de la sauvegarde ;
   - une version idiomatique de chaque rapport d'oral anglais (`courses/oral_idiomatic.js`, clé « date|thème »), avec les expressions de l'appli en gras ;
   - les voix (script lancé par l'apprenant), puis `AUDIO_MAP`.

### L'outil `tools/genere.js`

| Commande | Rôle |
|---|---|
| `node tools/genere.js doublons sauvegarde.json` | pour chaque mot noté : *nouveau*, *DÉJÀ* (avec l'endroit) ou *proche*. Accepte aussi `en:"pay off\|hook" es:lujo` ou un fichier texte `langue: mot` |
| `node tools/genere.js complet [liste] [sauvegarde.json]` | **le contrôle du génère** : pour chaque mot de la liste `tools/genere/AAAA-MM-JJ.txt`, il faut une unité, une traduction, un exemple traduit, une fiche avec astuce, les équivalents C1 (anglais), la variété (espagnol, lingala), les voix. Autour : unités `free: true`, histoire qui réemploie les mots, `CRS_WEEK` daté, mots notés dans l'appli tous dans la liste. Format de la liste : `tools/genere/LISEZMOI.md` |
| `node tools/genere.js semaine <sauvegarde> [jours]` | bilan juste de la semaine pour écrire `CRS_WEEK` : révisions, nouvelles, mémorisation (révisions non notées Encore), comparaison avec la semaine d'avant, les plus ratés (Encore), le retard. Notes du journal : 0 Encore, 1 Difficile, 2 Bien, 3 Facile |
| `node tools/genere.js traites` | écrit `courses/genere_traites.js` : les formes notées puis intégrées autrement (`=>`) ou laissées de côté (`!`) dans les listes. L'appli s'en sert pour les retirer de « Mots en attente » ; `complet` refuse le génère si ce fichier n'est pas à jour |
| `node tools/genere.js verif` | les fichiers se chargent ; **aucun compteur ne baisse depuis le dernier commit** (mots, fiches, unités, histoires, voix : un fichier tronqué est vu tout de suite) ; aucun mot renommé ; format des unités, fiches, histoires ; chaque voix a son fichier ; `sw.js` à jour ; aucune clé dans le dépôt |
| `node tools/genere.js voix` | liste ce que l'appli peut lire et qui n'a pas d'enregistrement, et l'ajoute à `tools/voix_textes.json` (marqué `n:1`) |
| `node tools/genere.js audio <dossier ou .zip>` | range les mp3 reçus dans `audio/<langue>/` et complète `audio/manifest.js` |
| `node tools/genere.js cache` | incrémente `CACHE_NAME` dans `sw.js` (une seule fois par mise en ligne) |
| `node tools/genere.js pret` | `verif` + tests automatiques (§10). **À lancer avant chaque `git push`.** |

`voix` et `pret` demandent Playwright (`NODE_PATH=$(npm root -g)`), les autres commandes rien.

`pret` lance `complet` tout seul dès qu'une liste récente existe et que les cours ont changé, ainsi que
`tests/genere.js` (les tests de l'outil lui-même).

Ordre type : écrire la liste → `doublons` → rédaction des données → `traites` → `complet` → `voix` → (voix générées sur le PC) → `audio` →
`cache` → `pret` → `git push`.

---

## 10. Développer et tester

```bash
python3 -m http.server 8000      # à la racine du dépôt
# puis http://localhost:8000/index.html
```

- Pas de compilation.
- **Tests automatiques** (Playwright ; le script lance son propre serveur) :

  ```bash
  npm i -g playwright && npx playwright install chromium     # une fois
  NODE_PATH=$(npm root -g) node tests/run.js                  # tout
  NODE_PATH=$(npm root -g) node tests/run.js fiches lecons    # seulement certains groupes
  APRENDE_BACKUP=ma-sauvegarde.json node tests/run.js sauvegarde   # avec une vraie sauvegarde
  ```

  Groupes : `boot` (démarrage sans erreur), `srs` (calcul FSRS), `donnees` (format des cours),
  `fiches` (chaque mot a sa fiche), `audio` (chaque voix de l'index existe), `progression`
  (les cartes existantes ne bougent pas), `ecrans` (tous les écrans, clair et sombre, et lisibilité
  de chaque texte sur son fond ; détail avec `node tests/run.js ecrans --contraste`), `lecons`,
  `histoires`, `conjugaison`, `bonus`, `rapport`, `difficiles`, `mots`, `c1`, `sauvegarde`, `github`, `fusion` (deux appareils simulés devant un faux GitHub, `tests/github.js`), `rappels`, `ordinateur`. À lancer avant chaque mise en ligne.
- Tester avec une sauvegarde réelle : la restaurer depuis Réglages, ou l'injecter dans
  `localStorage` avec un navigateur automatisé (Playwright).
- Publier : pousser sur la branche servie par GitHub Pages, après avoir incrémenté `CACHE_NAME`.

### Paquets à part (`SRS_DECKS`, js/srs-types.js)

Conjugaison (`conj_srs`), cartes en plus (`extra_srs`) et grammaire (`gram_srs`) ont chacun leur stockage et leur affichage. Réviser passe par `srsDeckOf(clé)` pour charger, afficher, corriger, noter et annuler : ajouter un paquet = une entrée dans `SRS_DECKS`, une file (`…Queue`) dans `srsBuildQueue`, un type dans `SRS_TYPES`, et les clés dans `backup.js` et `sync.js`.

Champs ajoutés à une carte bloquée : `pz` (date de mise en pause), `pzN` (nombre de pauses), `pzOn` (en pause ou tout juste revenue). `conj_stage` = `{ known: { temps: date }, since: { temps: date } }`.

### Doublons (`node tools/genere.js jumelles`)

`verif` et `pret` refusent deux cartes qui sont la même expression sous deux écritures (to, article, sb/sth, crochets, accents). Les vraies paires différentes sont dans `tools/jumelles_ok.json`, avec la raison.

### Tests

`marathon` : 900 gestes au hasard (graine fixe) sur 10 jours, avec les invariants de la file. `jour`, `bloque`, `etapes`, `grammaire`, `jumelles` : une partie par fonction.
