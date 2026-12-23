// Palette du clic droit : couleurs système Apple (mode clair). Le stockage
// conserve la clé et non la valeur, pour pouvoir retoucher une teinte sans
// invalider les jours déjà coloriés.
var COULEURS_JOUR = [
	['rouge', '#FF3B30'], ['orange', '#FF9500'], ['jaune', '#FFCC00'],
	['vert', '#34C759'], ['menthe', '#00C7BE'], ['cyan', '#32ADE6'],
	['ciel', '#5AC8FA'], ['bleu', '#007AFF'], ['indigo', '#5856D6'],
	['violet', '#AF52DE'], ['rose', '#FF2D55'], ['brun', '#A2845E'],
	['gris', '#8E8E93']
] ;

// Nom affiché d'une couleur (infobulle des pastilles) ; null ou '' : aucune.
var NOMS_COULEURS_EN = {
	rouge: 'red', orange: 'orange', jaune: 'yellow', vert: 'green', menthe: 'mint',
	cyan: 'cyan', ciel: 'sky', bleu: 'blue', indigo: 'indigo', violet: 'purple',
	rose: 'pink', brun: 'brown', gris: 'gray'
} ;
function nomCouleur(cle)
{
	if (!cle) { return Langue.t('Aucune couleur', 'No color') ; }
	return Langue.t(cle, NOMS_COULEURS_EN[cle] || cle) ;
}

// Personnalisations du semestre affiché.
function jourPersonnaliser(cal)
{
	var donnees = Stockage.donnees() ;
	jourSetCustomization(donnees.jourdetails) ;
	for (var [id, couleur] of Object.entries(donnees.jourcouleurs)) {
		jourAppliquerCouleur(id, couleur) ;
	}
	cal.querySelectorAll('.nom_mois[data-mois]').forEach(function(mois) {
		mois.dataset.defaut = mois.textContent ;
		var libelle = donnees.moislibelles[mois.dataset.mois] ;
		if (typeof libelle === 'string') { mois.textContent = libelle ; }
	}) ;

	var date = new Date() ;
	var jour = String(date.getDate()).padStart(2, '0') ;
	var mois = String(date.getMonth() + 1).padStart(2, '0') ;
	var aujourdhui = document.getElementById('j-' + jour + mois + date.getFullYear()) ;
	if (aujourdhui) {
		aujourdhui.classList.add('today') ;
		aujourdhui.addEventListener('click', function(e) {
			this.classList.toggle('today') ;
			this.classList.toggle('today_off') ;
			e.preventDefault() ;
		}) ;
	}
}

function detailsJourInit(cal)
{
	paletteInit(cal) ;
	cal.addEventListener('input', function(e) {
		var cible = e.target ;
		var id = cible.dataset.jour ;
		if (id) {
			var texte = cible.textContent ;
			Stockage.modifier(function(donnees) { donnees.jourdetails[id] = texte ; }) ;
		} else if (cible.dataset.mois) {
			enregistrerMois(cible) ;
		}
	}) ;
	cal.addEventListener('focusout', function(e) {
		if (e.target.dataset.mois) { enregistrerMois(e.target) ; }
	}) ;
	cal.addEventListener('keydown', function(e) {
		if (e.target.dataset.mois && e.key === 'Enter') { e.preventDefault() ; e.target.blur() ; }
	}) ;
}

function jourSetCustomization(jours, ferie)
{
	for (var [id, texte] of Object.entries(jours)) {
		var jour = document.getElementById('j-' + id) ;
		if (!jour) { continue ; }
		var annotation = jour.querySelector('[data-jour]') ;
		annotation.textContent = texte ;
		if (ferie) {
			annotation.classList.add('locked') ;
			jour.classList.add('ferie') ;
		}
	}
}

function jourDeleteCustomization()
{
	var cal = document.getElementById('calendrier') ;
	cal.querySelectorAll('[data-jour]:not(.locked)').forEach(function(jour) { jour.textContent = '' ; }) ;
	cal.querySelectorAll('.jour.colore').forEach(function(jour) { jourAppliquerCouleur(jour.id.slice(2), null) ; }) ;
	cal.querySelectorAll('.nom_mois[data-mois]').forEach(function(mois) { mois.textContent = mois.dataset.defaut ; }) ;
	Stockage.modifier(function(donnees) { Object.assign(donnees, Stockage.vide()) ; }) ;
	Periodes.effacer() ;
}

// Un libellé égal au nom par défaut n'est pas stocké. Un libellé vidé l'est.
function enregistrerMois(mois)
{
	var id = mois.dataset.mois ;
	var libelle = mois.textContent.trim() ;
	var valeur = libelle === mois.dataset.defaut ? undefined : libelle ;
	if (Stockage.donnees().moislibelles[id] === valeur) { return ; }
	Stockage.modifier(function(donnees) {
		if (valeur === undefined) { delete donnees.moislibelles[id] ; }
		else { donnees.moislibelles[id] = valeur ; }
	}) ;
}

function couleurHex(nom)
{
	for (var i = 0; i < COULEURS_JOUR.length; i++) {
		if (COULEURS_JOUR[i][0] === nom) { return COULEURS_JOUR[i][1] ; }
	}
	return null ;
}

// nom inconnu ou null : retire la couleur
function jourAppliquerCouleur(id, nom)
{
	var el = document.getElementById('j-' + id) ;
	if (!el) { return ; }
	var hex = couleurHex(nom) ;
	if (hex) {
		el.style.setProperty('--couleur-jour', hex) ;
		el.dataset.c = nom ; // rendus noir et blanc (noir-et-blanc.css)
		el.classList.add('colore') ;
	} else {
		el.style.removeProperty('--couleur-jour') ;
		delete el.dataset.c ;
		el.classList.remove('colore') ;
	}
}

function joursChangerCouleur(ids, nom)
{
	ids.forEach(function(id) { jourAppliquerCouleur(id, nom) ; }) ;
	var colorie = couleurHex(nom) ;
	Stockage.modifier(function(donnees) {
		for (var id of ids) {
			if (colorie) { donnees.jourcouleurs[id] = nom ; }
			else { delete donnees.jourcouleurs[id] ; }
		}
	}) ;
}

// Popover de choix de couleur, ouvert au clic droit sur un jour.
// Rattaché à <html> et non à <body> : le zoom posé sur <body> (mise à
// l'échelle écran) fausserait le positionnement en coordonnées viewport.
function paletteInit(cal)
{
	var pal = document.createElement('div') ;
	pal.id = 'palette-jour' ;
	pal.setAttribute('role', 'dialog') ;
	pal.setAttribute('aria-label', Langue.t('Couleur du jour', 'Day color')) ;
	pal.hidden = true ;
	var choix = [['', null]].concat(COULEURS_JOUR) ;
	for (var i = 0; i < choix.length; i++) {
		var b = document.createElement('button') ;
		b.type = 'button' ;
		b.className = 'pastille' + (choix[i][0] ? '' : ' aucune') ;
		b.dataset.couleur = choix[i][0] ;
		b.title = nomCouleur(choix[i][0]) ;
		if (choix[i][1]) { b.style.backgroundColor = choix[i][1] ; }
		pal.appendChild(b) ;
	}
	document.documentElement.appendChild(pal) ;

	var jourCourant = null ;
	// Pinceau : la dernière couleur choisie s'applique ensuite au clic
	// gauche sur un jour (un clic colore, un second retire). Choisir
	// « Aucune couleur » range le pinceau.
	var pinceau = null ;
	// vrai si le mousedown en cours a servi à fermer la palette : le clic
	// qui suit ne doit pas peindre le jour situé sous le curseur
	var clicFermeture = false ;

	function fermer() {
		if (pal.hidden) { return ; }
		pal.hidden = true ;
		jourCourant = null ;
	}

	function ouvrir(jourEl, x) {
		jourCourant = jourEl.id.slice(2) ;
		var actuel = Stockage.donnees().jourcouleurs[jourCourant] || '' ;
		for (var pastille of pal.children) {
			pastille.setAttribute('aria-pressed', pastille.dataset.couleur === actuel ? 'true' : 'false') ;
		}
		pal.hidden = false ;
		var r = jourEl.getBoundingClientRect() ;
		var vw = document.documentElement.clientWidth ;
		var vh = document.documentElement.clientHeight ;
		var pw = pal.offsetWidth, ph = pal.offsetHeight, fleche = 8, marge = 6 ;
		var left = Math.max(marge, Math.min(x - pw / 2, vw - pw - marge)) ;
		var dessous = r.bottom + fleche + ph + marge <= vh || r.top - fleche - ph < marge ;
		pal.classList.toggle('dessus', !dessous) ;
		pal.style.left = left + 'px' ;
		pal.style.top = (dessous ? r.bottom + fleche : r.top - fleche - ph) + 'px' ;
		// la flèche pointe sur le curseur même quand le popover est recalé
		pal.style.setProperty('--fleche-x', Math.max(14, Math.min(x - left, pw - 14)) + 'px') ;
		var sel = pal.querySelector('[aria-pressed="true"]') ;
		if (sel) { sel.focus({ preventScroll: true }) ; }
	}

	cal.addEventListener('contextmenu', function(e) {
		var jour = e.target.closest('.jour') ;
		if (!jour) { return ; }
		e.preventDefault() ;
		ouvrir(jour, e.clientX) ;
	}) ;

	pal.addEventListener('click', function(e) {
		var pastille = e.target.closest('.pastille') ;
		if (!pastille) { return ; }
		var nom = pastille.dataset.couleur || null ;
		if (jourCourant) { joursChangerCouleur([jourCourant], nom) ; }
		pinceau = nom ;
		cal.classList.toggle('pinceau', pinceau !== null) ;
		fermer() ;
	}) ;

	cal.addEventListener('click', function(e) {
		if (!pinceau || clicFermeture || e.target.closest('.bande')) { return ; }
		var jour = e.target.closest('.jour') ;
		if (!jour) { return ; }
		var id = jour.id.slice(2) ;
		joursChangerCouleur([id], Stockage.donnees().jourcouleurs[id] === pinceau ? null : pinceau) ;
	}) ;

	document.addEventListener('mousedown', function(e) {
		clicFermeture = !pal.hidden && !pal.contains(e.target) ;
		if (!pal.contains(e.target)) { fermer() ; }
	}) ;
	document.addEventListener('keydown', function(e) {
		if (e.key === 'Escape') { fermer() ; }
	}) ;
	for (var evenement of ['resize', 'scroll', 'blur', 'beforeprint']) {
		window.addEventListener(evenement, fermer) ;
	}
}
