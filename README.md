# calendrier.de
Le code source du site https://calendrier.sodadi.fr

## principe du site
- Afficher 6 mois de calendrier de manière basique.
- Personnaliser le contenu de chaque journée
- Imprimer sur une feuille A4 ou A3.
- KISS style ! "Keep It Simple Stupid"

### contraintes
Navigateurs récents uniquement (le CSS utilise grid, `color-mix()`, `:is()`).

## fonctions existantes
- affichage par défaut du mois en cours et des 5 mois suivants
- sur un téléphone tenu en portrait, les 3 premiers mois puis les 3 suivants en dessous ; l'impression garde les 6 mois côte à côte
- les jours ouvrés sont distinctement affichés
- les jours fériés sont nommés
- afficher 6 mois du calendrier à partir de n'importe quel mois de l'année. 
- saisie de texte dans le contenu d'une journée, du titre du calendrier ; le titre saisi est reporté dans l'URL et dans les liens vers les semestres précédent et suivant
- les personnalisations effectuées (textes, couleurs de jour, libellés de mois) sont enregistrées dans le localStorage du navigateur ; celles d'anciennes versions, stockées en cookie, y sont reprises au premier chargement
- des périodes (bandes de couleur, 4 au plus par jour) se posent en glissant sur les numéros de jour ; elles sont enregistrées dans le localStorage du navigateur
- le bouton **Actions**, à côté des flèches de navigation, ouvre la palette de commandes au clic ou au toucher. Le raccourci Cmd+Maj+P (macOS) ou Ctrl+Maj+P reste disponible. L’aide de découverte disparaît à la première ouverture de la palette ou si on la ferme (croix ou Échap). Ce choix est mémorisé dans le navigateur.
- la palette de commandes permet d'exporter le calendrier et de l'importer, en JSON (textes, couleurs, libellés de mois, périodes, titre) ou en iCalendar (jours annotés et périodes ; par exemple un fichier de jours fériés). À l'import, on choisit d'ajouter le fichier au calendrier (les jours en commun sont remplacés, les périodes s'ajoutent) ou de remplacer tout le calendrier. Elle permet aussi de saisir ou renommer le titre (« Définir le titre »), de réinitialiser le calendrier (« Réinitialiser le calendrier »), et de masquer ou réafficher la liste des périodes sous le calendrier (« Masquer la description des périodes » / « Afficher… », choix mémorisé dans le navigateur). Les formats sont décrits en tête de `public/static/js/calendrier.de/commandes.js` (JSON) et de `public/static/js/calendrier.de/ical.js` (correspondance avec iCalendar)
- la commande « Imprimer ou enregistrer en PDF » ouvre le dialogue d'impression du navigateur, où l'on choisit une imprimante ou l'enregistrement en PDF. Le nom de fichier proposé reprend le titre du calendrier et le premier mois affiché (« Claire - 2026-04 »). Dans Safari, un rappel invite d'abord à choisir l'orientation Paysage
- trois rendus noir et blanc pour une imprimante laser monochrome, choisis dans la palette de commandes (« Impression noir et blanc : trames », « : étiquettes », « : gris et légende » ; retour par « Impression : couleur ») ; l'écran passe alors en niveaux de gris. Le choix est mémorisé dans le navigateur, il n'est ni exporté ni effacé par Réinitialiser. Les rendus sont décrits en tête de `public/static/js/calendrier.de/noir-et-blanc.js`
- un mode sombre, à l'écran seulement (l'impression reste sur fond blanc) : il suit par défaut le réglage du système, et la palette de commandes permet de le forcer (« Affichage : automatique », « : clair », « : sombre »). Le choix est mémorisé dans le navigateur, il n'est ni exporté ni effacé par Réinitialiser. Sans effet en rendu noir et blanc, dont l'écran simule le papier
- une interface en français ou en anglais : par défaut la langue du navigateur (français si elle est le français, anglais sinon), que la palette de commandes permet de forcer (« Language: English » / « Langue : français »). Toute l'interface est traduite (mois, jours, palette, popovers, liste des périodes) ; les jours fériés, français, gardent leur nom français, et les textes saisis ne sont pas traduits. Le choix est mémorisé dans le navigateur, il n'est ni exporté ni effacé par Réinitialiser
- les urls sont simples et "jolies"
    - https://calendrier.sodadi.fr/2014/04 affiche les 6 mois de l'année 2014 a partir d'avril.
    - https://calendrier.sodadi.fr/Claire
Affiche les 6 mois a partir de la date du jour et "Claire" en titre de calendrier.

## fonctionnement et déploiement
Site 100 % statique, sans build : `public/index.html` et `public/static/js/calendrier.de/calendrier.js` calculent le calendrier, les semaines ISO et les jours fériés dans le navigateur. Les flèches et les boutons Précédent et Suivant du navigateur changent de semestre sans recharger la page.
Toutes les routes sont réécrites vers `index.html` par `netlify.toml`. Netlify déploie automatiquement chaque push sur `master`.

## vérification
Les tests de stockage s'exécutent avec `node --test outils/tests/stockage.test.cjs`.

Une modification de HTML ou de CSS se vérifie en comparant des captures à une référence. Les scénarios écran et impression figurent dans `outils/captures/captures.sh`. La date est fixée au 10 mars 2026 et les données de test se trouvent dans `outils/captures/fixture.js`.

La référence (`outils/captures/sortie/avant`) se génère sur le code de `master`, avant de modifier ; on la régénère une fois un changement visuel validé et commité. Les captures restent locales (ignorées par git) : elles dépendent de la version de Chrome et des polices de la machine.

    outils/captures/captures.sh outils/captures/sortie/avant   # référence, sur master
    outils/captures/captures.sh outils/captures/sortie/apres   # après modification
    outils/captures/compare.sh  outils/captures/sortie/avant outils/captures/sortie/apres

`compare.sh` indique pour chaque capture IDENTIQUE ou le nombre de pixels qui diffèrent, et dépose dans `sortie/avant-vs-apres/` les images où les écarts sont marqués en rouge.

Prérequis : Google Chrome, python3, poppler (`pdftoppm`), ImageMagick. La capture 1000x700 n'est pas zoomée : c'est la comparaison au pixel près de la mise en page écran. Les autres passent par la mise à l'échelle de `index.html` et bougent dès que la hauteur de la page change.

Pour essayer le site tel quel, sans date figée ni données de test : `outils/captures/serveur.py 8000 --local`, puis `http://127.0.0.1:8000/`. Le localStorage est propre à cette adresse : pour y retrouver ses personnalisations, les exporter depuis le site en ligne puis les importer (palette de commandes). Depuis une tablette du réseau local : `--reseau` au lieu de `--local`, puis `http://<ip du poste>:8000/`.

## fonctionalités à implémenter, un jour.
- localiser le calendrier
    - jours off ( fériés, ouvrables ) belges, canadiens, algériens, sénégalais...
- internationaliser
    - en langue anglaise, espagnol, portugais, allemand
- enregistrer un nom au calendrier pour le partager en lecture seule, réservé aux personnes authentifiées par email (voir [PARTAGE.md](PARTAGE.md)).
- créer des thèmes 

## LICENCE
APACHE V2.0

