// Mode sombre, à l'écran seulement (sombre.css). Choisi dans la palette de
// commandes : automatique (suit le réglage du système, par défaut), clair ou
// sombre. Enregistré dans le localStorage "affichage" (absent :
// automatique) ; comme le rendu d'impression, c'est une préférence
// d'affichage, ni exportée ni effacée par Réinitialiser.
//
// Pose la classe "sombre" sur <html> dès le chargement du script, dans
// <head> : pas d'éclair blanc avant le passage en sombre.
var Sombre = (function () {
	'use strict';

	var CLE = 'affichage';
	var t = Langue.t;
	var MODES = [
		{ cle: '', libelle: t('Affichage : automatique (selon le système)', 'Display: automatic (system setting)') },
		{ cle: 'clair', libelle: t('Affichage : clair', 'Display: light') },
		{ cle: 'sombre', libelle: t('Affichage : sombre', 'Display: dark') }
	];
	var systeme = window.matchMedia('(prefers-color-scheme: dark)');

	var mode = lire();

	function lire() {
		var m = null;
		try { m = localStorage.getItem(CLE); } catch (e) {}
		return m === 'clair' || m === 'sombre' ? m : '';
	}

	function appliquer() {
		var sombre = mode === 'sombre' || (mode === '' && systeme.matches);
		document.documentElement.classList.toggle('sombre', sombre);
	}

	function choisir(m) {
		mode = m;
		try {
			if (m) { localStorage.setItem(CLE, m); } else { localStorage.removeItem(CLE); }
		} catch (e) {}
		appliquer();
	}

	appliquer();
	systeme.addEventListener('change', appliquer);
	MODES.forEach(function (m) {
		Commandes.ajouter(m.libelle, function () { choisir(m.cle); });
	});

	return { choisir: choisir };
})();
