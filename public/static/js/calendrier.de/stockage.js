// Les personnalisations forment un seul état. Les préférences et le titre
// (dans l'URL) sont gérés séparément.
var Stockage = (function () {
	'use strict';

	var CLE = 'calendrier';
	var ANCIENNES_CLES = ['jourdetails', 'jourcouleurs', 'moislibelles', 'jourbandes'];
	var courant;

	function vide() {
		return { jourdetails: {}, jourcouleurs: {}, moislibelles: {}, jourbandes: [] };
	}

	function lireCle(cle) {
		try { return localStorage.getItem(cle); } catch (e) { return null; }
	}

	function decoder(brut) {
		try { return JSON.parse(brut); } catch (e) { return null; }
	}

	// Reprise des cookies au format de jquery-cookie 1.3.1.
	function lireCookie(cle) {
		var cookies;
		try { cookies = document.cookie; } catch (e) { return null; }
		for (var cookie of cookies.split('; ')) {
			var parts = cookie.split('=');
			try {
				if (decodeURIComponent(parts.shift().replace(/\+/g, ' ')) !== cle) { continue; }
				var valeur = decodeURIComponent(parts.join('=').replace(/\+/g, ' '));
				return valeur.startsWith('"') ? valeur.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\') : valeur;
			} catch (e) {} // cookie tiers mal encodé
		}
		return null;
	}

	function normaliser(donnees) {
		var etat = vide();
		for (var cle of ANCIENNES_CLES) {
			var valeur = donnees[cle];
			if (valeur && typeof valeur === 'object' && Array.isArray(valeur) === (cle === 'jourbandes')) {
				etat[cle] = valeur;
			}
		}
		return etat;
	}

	function lire() {
		var brut = lireCle(CLE);
		if (brut !== null) { return normaliser(decoder(brut) || {}); }

		var ancien = {};
		for (var cle of ANCIENNES_CLES) {
			var valeur = lireCle(cle);
			ancien[cle] = decoder(valeur ?? (cle === 'jourbandes' ? null : lireCookie(cle)));
		}
		return normaliser(ancien);
	}

	function enregistrer(donnees) {
		var migration = localStorage.getItem(CLE) === null;
		localStorage.setItem(CLE, JSON.stringify(donnees));
		// L'ancien stockage reste disponible tant que l'écriture a échoué.
		if (migration) {
			for (var cle of ANCIENNES_CLES) {
				try {
					localStorage.removeItem(cle);
					if (cle !== 'jourbandes' && lireCookie(cle) !== null) {
						document.cookie = cle + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax';
					}
				} catch (e) {} // la nouvelle clé est déjà la source de référence
			}
		}
	}

	function relire() { courant = lire(); }
	function donnees() { return courant; }

	function modifier(appliquer) {
		// Garder l'édition visible si le stockage est bloqué ou plein.
		appliquer(courant);
		try {
			// Conserver les données indépendantes déjà enregistrées par un autre onglet.
			var dernier = lire();
			appliquer(dernier);
			enregistrer(dernier);
		} catch (e) {}
	}

	return { vide: vide, lire: lire, relire: relire, donnees: donnees, enregistrer: enregistrer, modifier: modifier };
})();
