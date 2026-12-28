# ¡Aprende! — Documentation fonctionnelle

Ce document décrit ce que fait l'application, écran par écran, du point de vue de l'utilisateur.
Pour le code et les formats de données, voir [TECHNIQUE.md](TECHNIQUE.md) ; pour adapter l'appli à
d'autres langues ou à un autre apprenant, voir [PERSONNALISER.md](PERSONNALISER.md).

---

## 1. En bref

¡Aprende! est une application web installable sur téléphone (PWA) pour apprendre du vocabulaire et
des tournures dans trois langues, depuis le français :

| Langue | Objectif visé | Particularités |
|---|---|---|
| 🇪🇸 Espagnol | B2, compréhension orale native | chaque mot est situé : Espagne (castellano), Amérique latine ou les deux |
| 🇬🇧 Anglais | C1, oral américain | équivalents C1/C2, phonétique « à la française », exercices d'accent |
| 🇨🇩 Lingala | B2, lingala de RDC (Kinshasa) | mots non confirmés marqués « à vérifier », pas de voix |

L'appli fonctionne sans serveur et sans IA au moment de l'utilisation : tout le contenu (mots,
exemples, fiches, leçons, histoires, voix) est préparé à l'avance et livré avec l'appli.

---

## 2. Navigation

Une barre d'onglets en bas de l'écran donne accès aux six espaces :

| Onglet | Contenu |
|---|---|
| 🗺️ **Parcours** | cours structurés en unités et en nœuds (leçons, révision, boss, coffre) |
| 🧠 **Réviser** | révision espacée des cartes (algorithme FSRS) |
| 🎮 **Jeux** | les mini-jeux de la langue choisie |
| ⚔️ **Héros** | personnage RPG, quêtes du jour, badges |
| 🏪 **Boutique** | objets achetés avec l'or gagné |
| ⚙️ **Réglages** | langue, objectifs, sons, notifications, sauvegarde |

La langue active se choisit à l'ouverture (écran de choix de langue) et change le contenu de tous
les onglets. Chaque langue a sa couleur de fond dans les onglets Réviser et Jeux : pêche pour
l'espagnol, bleu pour l'anglais, turquoise pour le lingala.

---

## 3. Parcours (cours)

- Les cours sont découpés en **sections** (A1, A2, B1, B2, « Perso »…) puis en **unités** thématiques.
- Chaque unité comporte **6 nœuds** : 3 leçons de découverte, une révision, un **boss** et un **coffre**.
  Une unité se débloque quand la précédente est commencée ; les unités « accès libre » sont toujours ouvertes.
- Le bouton **📘 Guide** d'une unité affiche la règle de grammaire, la liste des mots avec leur
  exemple, le bouton 🔊 et l'accès à la fiche de chaque mot.
- Les leçons mélangent plusieurs exercices : QCM, texte à trous, association, traduction libre
  (avec correction tolérante grâce aux fiches), écoute.
- La section **« Perso »** (en tête de liste) regroupe les mots ajoutés par l'apprenant chaque semaine
  et les cartes qu'il rate le plus. Elle est mise à jour à chaque « génère » (voir §10).
- Les mots appris en cours sont ajoutés automatiquement à la pile de révision.

---

## 4. Réviser (répétition espacée)

L'écran de révision montre une carte à la fois :

1. **Recto** : le mot dans la langue étudiée, avec son niveau (anglais) et son état
   (« Apprentissage », « Sangsue »). Toucher la carte la retourne.
2. **Verso** : la traduction, l'exemple, les équivalents C1/C2 (anglais) et le bouton
   **＋ Fiche : variantes et pièges**.
3. L'apprenant se note : **Encore**, **Difficile**, **Bien** ou **Facile**. Sous chaque bouton,
   l'intervalle avant la prochaine révision (ex. « 10 min », « 3 j »).

Autres éléments de l'écran :

- compteurs **Nouvelles / À revoir / Acquis**, barre de progression de la session ;
- réglage **Nouvelles / jour** (nombre de nouvelles cartes introduites chaque jour) ;
- **mode rattrapage** : quand plus de 60 révisions d'une langue sont en retard (dues avant aujourd'hui), il s'active tout seul : 40 révisions par jour au maximum, les cartes les plus oubliées d'abord (probabilité de rappel FSRS la plus basse), et pas de nouvelles cartes dans cette langue (mots, conjugaison, production, écoute). Il s'arrête quand le retard redescend à 20. Un bandeau l'indique, avec un bouton pour le désactiver ; en fin de quota, « Continuer : 20 cartes de plus » ;
- **rappel à l'ouverture** : à chaque ouverture de l'appli (et au retour après 20 min d'absence), une fenêtre indique les cartes d'espagnol puis d'anglais qu'il reste à faire aujourd'hui (« Ça fait 3 jours que tu n'as pas révisé l'espagnol… »), avec un bouton pour réviser chaque langue, « Plus tard » et « Plus aujourd'hui » ;
- **tes mots d'abord** : jusqu'aux deux tiers des nouvelles cartes du jour viennent des unités « Perso » (tes listes de génère), les plus récentes d'abord ; la carte porte l'étiquette « ✨ Ton mot » ;
- **cartes en plus, niveau 2** : une carte de production ou d'écoute réussie 3 fois (et revenant à 7 jours ou plus) passe à la phrase. Production : traduire la phrase d'exemple depuis le français, ou, sans traduction, compléter la phrase à trous. Écoute : écouter la phrase et dire ce qu'elle veut dire (on se note soi-même), ou, sans traduction, dictée en deux écoutes sans ralenti ;
- **🔀 Mots confondus** (bouton dans Réviser) : 8 phrases à trous où il faut choisir le bon mot parmi ses voisins de même sens (familles connues + mots de l'appli qui partagent une traduction avec tes mots les plus ratés). Un synonyme qui marche aussi n'est pas pénalisé ; une vraie confusion fait revenir la carte demain ;
- **suivi de l'oral** : dans « Mes textes oraux » et le tableau C1, la courbe du niveau de chaque rapport (objectif C1) et la régularité (dernier vocal, vocaux sur 30 jours) ; à l'ouverture, un rappel si aucun vocal depuis 7 jours, avec un bouton vers les consignes Gemini ;
- **lissage de la charge** (réglage « 📉 Charge max / jour », 100 par défaut, 0 = désactivé) : l'appli regarde les 7 prochains jours ; si un jour dépasse la charge max (révisions de mots + cartes en plus + conjugaison), les nouvelles cartes du jour sont coupées ; s'il en approche (80 %), elles sont divisées par deux. La ligne d'aide l'indique (« 📉 lissage : 112 cartes prévues jeudi ») ;
- **⏱️ séance mixte** (carte de l'accueil, et bouton du rappel d'ouverture) : 15 minutes, l'espagnol d'abord puis l'anglais, le temps partagé selon ce qu'il reste dans chaque langue (au moins un quart chacune). Une langue finie plus tôt laisse son temps à l'autre. Bandeau avec le temps restant, bouton « Arrêter », bilan à la fin ;
- le compteur **✨ Acquis** ouvre l'annuaire sur l'onglet « Acquis » : les cartes dont la prochaine révision est dans 3 semaines ou plus (même règle que le plan C1), avec la date de leur prochain passage ;
- **↶** annule la dernière note ; **📊** statistiques ; **📅** planning des révisions à venir ;
  **📖** annuaire de tous les mots, avec filtres par source (vocabulaire, journal, cours) ;
- **Simulation** : un jour = 3 secondes, pour voir l'algorithme travailler ;
- au clavier : Espace = révéler, 1 à 4 = noter, Z = annuler.

Les cartes oubliées 8 fois deviennent des **sangsues**. Les cartes en apprentissage reviennent
dans la même séance (1 min, puis 10 min).

### Cartes en plus : production et écoute

En plus des cartes de base, pour les mots déjà bien connus :

- **Production** (carte verte) : le français est affiché, il faut retrouver le mot, en le tapant ou en le
  disant à voix haute avant de révéler ;
- **Écoute** (carte violette, espagnol et anglais) : on entend une phrase enregistrée, sans la voir, et on
  la retrouve.

Chaque type a son réglage par jour dans « Cartes en plus » (8 par défaut, 0 pour couper). Ces cartes ont
leur propre calendrier et ne tombent jamais le même jour que la carte de base du même mot.

**Atelier des cartes difficiles** : le bouton rouge de l'écran Réviser regroupe les cartes les plus
ratées. Pour chacune : l'astuce d'abord, le mot, ses pièges, puis un test. C'est un entraînement libre,
qui ne change pas le calendrier.

### Conjugaison (espagnol)

Des cartes « verbe + temps » se mêlent aux mots : une phrase à trou avec son déclencheur
(« Ayer yo ___ un problema », *tener*), on tape la forme. Les accents comptent. Après la réponse,
la carte montre pourquoi ce temps s'emploie et le tableau des six personnes. Le réglage
« Conjugaison / jour » fixe leur nombre (10 par défaut, 0 pour les couper).

Neuf temps : présent, prétérit, passé composé, imparfait, futur, subjonctif, impératif (y compris avec
pronoms collés : *dámelo*, *levántate*), conditionnel et subjonctif imparfait. Chaque carte a sa phrase.
Le réglage « ustedes » (Réglages ou Atelier conjugaison) retire *vosotros* pour l'espagnol d'Amérique latine.

Les leçons espagnoles contiennent aussi 2 ou 3 de ces phrases, limitées aux temps déjà vus dans
le parcours. Un mot ou un verbe raté en leçon revient plus tôt dans Réviser.

### Tableau de bord (statistiques)

Cartes à réviser, série de jours, révisions du jour, rétention réelle sur 30 jours ; répartition du
paquet ; 7 derniers jours comparés à la semaine d'avant ; activité sur 6 mois ; révisions à venir ;
répartition des réponses.

En anglais s'ajoute le **suivi du programme C1** : semaine et phase en cours, mots acquis et cartes en
cours par rapport à l'objectif de la semaine et à la cible finale, rythme de nouvelles cartes sur 14 jours,
date estimée d'arrivée à la cible (une carte commencée est comptée acquise au bout de 5 semaines environ),
unités terminées, jours complets, conversations et écoutes de la semaine.

**Rapports d'oral** : le programme C1 propose deux consignes à copier, « Gemini » (à envoyer avec un
enregistrement audio : thème de la semaine, vocal libre ou lecture d'un texte) et « ChatGPT » (conversation en direct, on écrit RAPPORT à la fin). Les deux
demandent le même format de rapport. « Importer le rapport » le lit : on coche les corrections et le
vocabulaire à garder, ils rejoignent les mots en attente, et le rapport est joint à la sauvegarde.

---

## 5. Fiches de mots

Chaque mot révisable a une **fiche**, ouverte depuis la carte, le guide d'une unité ou le bilan :

- **variété de langue** : 🇪🇸 Espagne, 🌎 Amérique latine ou 🌐 les deux ; pour le lingala,
  forme de Kinshasa, lingala standard ou ⚠️ à vérifier ;
- **exemple** avec sa traduction et sa lecture à voix haute ;
- **💡 Pour retenir** : une astuce de mémorisation ;
- **Se dit aussi** : synonymes et variantes, avec leur nuance ;
- **⚠️ Pièges** : erreurs typiques d'un francophone, barrées, avec l'explication.

Ces mêmes données servent à corriger la traduction libre : une variante est comptée juste,
un piège est compté faux avec son explication.

---

## Noter un mot (« + mot »)

Sur Parcours et Jeux, le bouton jaune **+ mot** ouvre une fenêtre pour noter un mot rencontré dans
la journée : la langue (ou « Français → les deux » pour un mot à traduire), le mot, et si on veut
l'endroit où on l'a vu. Tout marche hors connexion.

- Un mot déjà présent dans l'appli est refusé tout de suite, avec un lien vers sa fiche.
- La liste se consulte, se corrige et se copie depuis la même fenêtre.
- Elle part avec la sauvegarde du vendredi (bouton « génère ») ; les mots la quittent d'eux-mêmes
  une fois arrivés dans l'appli.

## Badges et succès

61 succès, rangés en trois sections : Général, Anglais, Espagnol. Ceux par langue suivent les mots
acquis, les révisions, les unités, les histoires, la rétention, les cartes de production et d'écoute,
les rapports d'oral et le programme C1 (anglais), la conjugaison et l'Atelier (espagnol). Les succès
pas encore obtenus montrent une barre de progression ; ils se vérifient tout seuls après une révision,
une leçon, une partie de l'Atelier ou un import de rapport.

## 6. Jeux

En espagnol, l'onglet montre d'abord les jeux où l'on produit le mot (Frappe le mot, Survie, Wordle,
Blitz, Anagramme, Atelier conjugaison, Leçons) ; les autres sont dans « Plus de jeux ».

**Atelier conjugaison** : on choisit un temps (ou « Mélange »), un type d'exercice (mixte, phrases à
trou, QCM, tableau complet) et une longueur. Les accents comptent, chaque temps garde ses étoiles, et
les verbes ratés sont listés à la fin puis reviennent dans Réviser. Il remplace l'ancien entraîneur,
le QCM de conjugaison et le tableau à compléter.

| 🇪🇸 Espagnol (19) | 🇬🇧 Anglais (11) | 🇨🇩 Lingala (3) |
|---|---|---|
| Flashcards, QCM rapide, Frappe le mot, Mode vitesse, Mode survie | Flashcards, QCM, Frappe le mot, Mode survie | Flashcards, QCM, Frappe le mot |
| Entraîneur, QCM et tableau de conjugaison | SRS prononciation US, Leçons accent américain | |
| Leçons subjonctif et gérondif | Phrases C1 natives, Délatinise, Connected speech, Réactions natives, Accent tonique | |
| Palette synesthésique, Mind map, Lettres colorées, Aura personnalisée, Calendrier des mots | | |
| Wordle, Anagramme, Qui suis-je ?, Blitz, Chaîne de mots | | |

Dans **SRS prononciation US**, « ⏺ M'enregistrer et comparer » enregistre la phrase, puis lit la voix américaine et la tienne à la suite,
avec leur forme et leur durée. L'enregistrement reste sur l'appareil et disparaît à la phrase suivante. « 👂 Me comprend-on ? » montre
les mots que le téléphone a reconnus.

Écrans communs : **Session rapide** (sous-paquet aléatoire de 15, 30 mots ou tout le paquet,
dans le mode de jeu choisi), **Réviser par jour** (les mots d'une session du journal),
**Journal des mots** (les mots classés par date d'ajout), **Grammaire** (règles et révision des règles),
**Stories** (dialogues à choix, voir ci-dessous).

### Stories

Dialogues interactifs qui réemploient le vocabulaire de la semaine. L'apprenant choisit ses
répliques : la bonne formulation, un calque du français (expliqué) ou une version correcte mais
moins idiomatique. Des questions de compréhension ponctuent l'histoire. Les répliques sont lues
avec une voix d'homme ou de femme selon le personnage.

---

## 7. Voix

- L'anglais (voix américaines) et l'espagnol (voix d'Espagne) sont lus avec des **voix
  pré-enregistrées** (Google Cloud Chirp 3 HD : Puck et Aoede en anglais, Achird et Aoede en espagnol).
- Si un texte n'a pas d'enregistrement, ou hors connexion, l'appli utilise la **voix du téléphone**.
- Le lingala n'a pas de voix pour l'instant (voir TECHNIQUE.md, §7).

---

## 8. Héros, quêtes et boutique (RPG)

- Un **héros** avec niveau, points de vie, XP et une classe (Mage, Guerrier, Érudit, Ranger…).
- **7 quêtes du jour** : réviser 7 cartes et faire une leçon dans chaque langue, étudier les trois langues.
- Un **boss** perd des PV à chaque bonne réponse ; les erreurs coûtent des PV au héros.
- L'**or** gagné s'échange à la boutique : potion de soin, gel de série (protège la série un jour
  sans activité), changement de classe.
- **Série** de jours avec paliers animés (7 j → 365 j) et alerte quand la série est menacée.
- **Badges** : premières leçons, boss, séries, cartes révisées, trilingue…
- **Objectifs du jour** : minutes d'étude par langue, avec barres de progression.

---

## 9. Réglages, sauvegarde, synchronisation

- **Sons** et **vibrations**, **notifications** de rappel (heure réglable, alerte de série).
- **Voix par-dessus ma musique** (activé par défaut) : les voix ne coupent pas la musique ou la vidéo en cours.
  Sur iPhone, elles se taisent alors en mode silencieux.
- **Sauvegarde** : exporte toute la progression dans un fichier `aprende-progres-AAAA-MM-JJ.json`
  (partage natif sur téléphone) ; **restauration** depuis ce fichier.
- **Sauvegarde automatique** (Réglages → Données) : la progression part toute seule dans un dépôt GitHub
  privé, un fichier par jour et par appareil. On crée le dépôt et une clé limitée à ce dépôt, puis on la colle dans
  l'appli. **Restaurer** liste les sauvegardes ; l'état actuel est d'abord mis de côté. Une restauration met la fusion
  en pause sur cet appareil, sinon elle ramènerait tout de suite ce qu'on vient d'enlever.
- **Fusion** : avec une clé pour le même dépôt sur l'iPhone et sur l'ordinateur, les deux progressions n'en font qu'une. On peut réviser
  sur l'un, l'autre, ou les deux sans connexion : à l'ouverture suivante, chaque appareil reprend les révisions de l'autre. Une même
  carte révisée des deux côtés compte ses deux révisions. L'XP et les minutes s'additionnent ; les mots en attente, rapports, leçons, badges et
  limites par jour suivent ; une réponse annulée l'est partout. Thème, fonds, sons et rappels restent propres à chaque appareil.
- **Rappels de révision** (Réglages → Notifications) : même appli fermée, une notification par langue avec son drapeau et les cartes qu'il
  reste (« 🇪🇸 Espagnol : 66 cartes à faire »). Chaque langue a son interrupteur et ses heures, de 8 h à 22 h ; une langue finie n'envoie rien.
  Toucher la notification ouvre Réviser dans cette langue. Demande la sauvegarde GitHub ; les envois ont parfois quelques minutes de retard.
  Sur iPhone, l'appli doit être ouverte depuis l'icône de l'écran d'accueil.
- **Sur ordinateur** (1024 px ou plus) : langues et menu à gauche, recherche dans les trois langues en haut (touche `/`), profil,
  cartes à revoir et derniers mots à droite. Dans Réviser, la carte et les 4 notes restent visibles, les réglages sont sur le côté.
  Réglages → Apparence → Version ordinateur pour revenir à l'affichage du téléphone.
- **Nouvelle version** : un bandeau en haut de l'écran propose de l'installer d'un toucher.
- **Aucun compte** : sans clé GitHub, tout reste sur l'appareil et rien n'est envoyé.
- **Bilan de la semaine** : révisions, réussite, mots les plus ratés, et un mot de l'auteur des contenus.

---

## 10. Le « génère » du vendredi (cycle de contenu)

Le contenu évolue chaque semaine selon ce cycle :

1. Pendant la semaine, l'apprenant note les mots rencontrés (séries, conversations…).
2. Le vendredi, il envoie sa sauvegarde depuis l'appli (bouton « génère »). Un bandeau le lui rappelle.
3. Le contenu de la semaine est produit hors de l'appli et poussé sur le dépôt :
   cartes, unité thématique dans la section « Perso », fiches, exemples, histoires, phrases de
   prononciation, voix, bilan.
4. L'appli se met à jour d'elle-même au rechargement suivant.

Le détail technique de ce cycle est dans [PERSONNALISER.md](PERSONNALISER.md), §6.

## Test de niveau d'anglais

Dans le widget C1 : « 📝 Test de niveau », puis, une fois l'écrit passé, « 🎙️ Test oral de niveau » tant qu'aucun rapport de test oral n'est importé. Lien aussi dans le bilan anglais (js/level-test.js).
- Vocabulaire : 32 questions, 8 par niveau B1, B2, C1, C2. Grammaire : 24 questions, 6 par niveau. Choix multiples + « Je ne sais pas ».
- Niveau d'une partie : le plus haut niveau réussi à 75 % ou plus, en montant depuis le B1 sans trou.
- Oral : trois sujets, une consigne Gemini au format du rapport habituel (THEME « Test de niveau oral »), importée avec « 📥 Importer le rapport ».
- Résultats dans `level_tests` (sauvegardés avec la progression), avec les erreurs.

## Cartes jumelles

Quand une expression existe sous deux écritures (« get hold of sb » / « to get hold of sb »), seule la carte principale sort en révision (`srsTwinOf` dans js/stats.js). La jumelle garde ses données. Les paires trop différentes pour être repérées seules sont dans `SRS_TWINS`. Même règle pour les cartes d'écoute et de production (`xcHidden`), et pour les cartes doubles « a / b » (*despertar / despertarse*) quand chaque mot a déjà sa carte (`srsSlashMain`). Une carte masquée n'est comptée « à faire » nulle part (`srsDueCount`).

## Filtre par type et « Autre carte » (Réviser)

Au-dessus de la carte (js/srs-types.js) :
- **menu des types** : toutes, Nouvelles et À revoir (exactement les cartes des deux compteurs du haut ; une carte qu'on vient de commencer passe dans « À revoir »), Mes mots (unités Perso), Conjugaison (espagnol), Production, Écoute. Chaque type affiche son nombre de cartes. Il choisit seulement ce qui sort maintenant : ni le calendrier ni les compteurs ne changent. Il revient à « toutes » à chaque ouverture de Réviser.
- **🎲 Autre carte** (touche A) : repousse la carte à la fin de la séance, sans la noter ni toucher à son calendrier.

## La journée commence à 4 h

Une séance avant 4 h du matin compte pour la veille : série, nouvelles cartes du jour, cartes à revoir, quêtes, bilans, plan C1. Tout passe par `js/day.js` (heure locale, changements d'heure compris).

## Cartes qui bloquent

Une carte (mot ou expression) notée « Encore » 4 fois en 14 jours sort de la pile pour 3 jours, puis 5, puis 7 si elle rebloque. Le bouton « Encore » l'annonce (« pause 3 j »). Elle passe en tête de l'atelier, avec une deuxième phrase et un test à trou, et revient seule avec l'étiquette « 🧗 De retour », l'astuce et l'autre phrase au verso. Une réponse réussie la débloque. Les phrases sont dans `courses/phrases2.js` ; à défaut, l'appli en cherche une dans les histoires.

## Conjugaison espagnole par étapes

Deux temps à la fois, dans l'ordre : présent, prétérit, passé composé, imparfait, futur, subjonctif, impératif, conditionnel, subjonctif imparfait. Un temps est acquis à 80 % de bonnes réponses du premier coup sur les 15 dernières (12 au moins) ; le suivant s'ouvre. Les temps acquis restent en révision, les suivants attendent sans rien perdre. Le bouton 🎯 (Cartes en plus) montre l'avancée et permet de valider ou de reprendre un temps à la main.

## Grammaire anglaise

Cartes « 🧩 Grammaire » mêlées aux mots anglais : phrase à trou, réponse à taper, règle et erreur typique après la réponse. 28 règles, 168 phrases (`courses/grammar_en.js`), choisies d'après le test de niveau et les rapports d'oral. Une carte = 2 phrases d'une règle ; 4 nouvelles cartes par jour au plus. Réglage « 🧩 Grammaire / jour » (8 par défaut, 0 pour couper). Les contractions sont acceptées.
