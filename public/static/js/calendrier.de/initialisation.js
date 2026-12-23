Calendrier.init();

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
