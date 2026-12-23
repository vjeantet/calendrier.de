Calendrier.init();

// Téléphone tenu en portrait : 3 mois puis les 3 suivants dessous (classe
// "portrait" de <html>, calendrier.css). La fenêtre d'affichage est réduite à
// la largeur de 3 mois (495 px + marges de <body>) : tout est agrandi
// d'autant, popovers compris, sans zoom. En paysage, elle reprend les 980 px
// que les navigateurs mobiles appliquent par défaut. Tablettes et ordinateurs
// ne sont pas concernés.
(function () {
	if (!screen.orientation) { return; }
	var vue = document.createElement('meta');
	vue.name = 'viewport';
	// Largeur réelle en portrait, quelle que soit la largeur demandée par la
	// balise viewport. screen.width seul ne suffit pas : le mode appareil de
	// Chrome peut y laisser la taille de l'écran de l'ordinateur.
	function largeur() {
		var v = window.visualViewport;
		return Math.min(screen.width, v ? v.width * v.scale : Infinity);
	}
	// orientation de l'écran et non de la fenêtre : le clavier virtuel peut
	// rendre celle-ci plus large que haute
	function orienter() {
		var portrait = screen.orientation.type.indexOf('portrait') === 0 &&
			matchMedia('(pointer:coarse)').matches && largeur() <= 600;
		var contenu = 'width=' + (portrait ? 511 : 980);
		document.documentElement.classList.toggle('portrait', portrait);
		if (vue.content !== contenu) { vue.content = contenu; }
		if (portrait && !vue.isConnected) { document.head.appendChild(vue); }
	}
	orienter();
	screen.orientation.addEventListener('change', orienter);
	// la largeur peut changer (appareil pliant, mode appareil de Chrome) ou
	// n'être connue qu'une fois la page mise en page
	window.addEventListener('load', orienter);
	window.addEventListener('resize', orienter);
	if (window.visualViewport) { visualViewport.addEventListener('resize', orienter); }
})();

// Écran : grossit le calendrier (proportions conservées) jusqu'à la
// hauteur de la fenêtre, limité par la largeur, jamais sous la taille
// d'origine. Centré horizontalement. print.css neutralise zoom et marges.
// La liste des périodes (#periodes) est exclue de la mesure : elle se
// place sous le calendrier, accessible en défilant, sans le rétrécir.
(function () {
	var b = document.body, de = document.documentElement, pending = false;
	function fit() {
		pending = false;
		var liste = document.getElementById('periodes');
		if (liste) { liste.style.display = 'none'; }
		ajuster();
		if (liste) { liste.style.display = ''; }
	}
	function ajuster() {
		b.style.zoom = '';
		b.style.margin = '';
		var cs = getComputedStyle(b);
		var h = b.offsetHeight + parseFloat(cs.marginTop) + parseFloat(cs.marginBottom);
		var w = b.offsetWidth + parseFloat(cs.marginLeft) + parseFloat(cs.marginRight);
		// centré seulement s'il y a la place (sinon auto => marge 0)
		if (de.clientWidth > w) { b.style.margin = cs.marginTop + ' auto'; }
		var s = Math.floor(Math.min(de.clientHeight / h, de.clientWidth / w) * 1000) / 1000;
		// le rendu zoomé n'est pas strictement linéaire (arrondi des
		// hauteurs de ligne) : on corrige d'après le dépassement réel
		for (var i = 0; i < 4 && s > 1; i++) {
			b.style.zoom = s;
			var r = Math.min(de.clientHeight / de.scrollHeight, de.clientWidth / de.scrollWidth);
			if (r >= 1) { return; }
			s = Math.floor(s * r * 1000) / 1000 - 0.001;
		}
		if (s <= 1) { b.style.zoom = ''; }
	}
	function schedule() {
		if (!pending) { pending = true; requestAnimationFrame(fit); }
	}
	fit();
	window.addEventListener('load', fit);
	window.addEventListener('resize', schedule);
})();
