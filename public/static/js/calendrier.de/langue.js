// Langue de l'interface : français ou anglais. Par défaut, celle du
// navigateur : français si sa langue préférée est le français (fr, fr-FR,
// fr-CA...), anglais sinon. La palette de commandes permet de la forcer
// (« Language: English », « Langue : français »), chaque commande étant
// libellée dans la langue qu'elle propose. Le choix est enregistré dans le
// localStorage "langue" (absent : langue du navigateur), et retiré s'il
// revient à celle du navigateur. Comme le mode sombre, c'est une préférence
// d'affichage, ni exportée ni effacée par Réinitialiser.
//
// Toute l'interface est traduite : noms des mois, initiales des jours,
// palette de commandes et ses messages, popovers, liste des périodes, légende
// du noir et blanc, titre de la page. Ne le sont pas : les jours fériés,
// français, gardent leur nom français ; les données saisies ; les clés
// stockées (couleurs, classes J_<initiale>).
//
// Chargé avant les autres scripts : calendrier.js et commandes.js lisent la
// langue au rendu. Changer de langue recharge la page, qui se reconstruit
// dans la nouvelle langue (noms de mois par défaut compris, detailsjour.js).
var Langue = (function () {
	'use strict';

	var CLE = 'langue';

	var navigateur = /^fr\b/i.test(navigator.language || '') ? 'fr' : 'en';
	var code = lire();

	function lire() {
		var l = null;
		try { l = localStorage.getItem(CLE); } catch (e) {}
		return l === 'fr' || l === 'en' ? l : navigateur;
	}

	// texte dans la langue courante
	function t(fr, en) { return code === 'en' ? en : fr; }

	function choisir(l) {
		try {
			if (l === navigateur) { localStorage.removeItem(CLE); } else { localStorage.setItem(CLE, l); }
		} catch (e) {}
		location.reload();
	}

	document.documentElement.lang = code;
	// Commandes est défini par un script chargé après celui-ci
	$(function () {
		Commandes.ajouter(function () {
			return code === 'en' ? 'Langue : français' : 'Language: English';
		}, function () { choisir(code === 'en' ? 'fr' : 'en'); });
	});

	return { code: code, t: t, choisir: choisir };
})();
