// Rendu du calendrier semestriel dans le navigateur (remplace l'ancien serveur Go).
//
// Routes reconnues (identiques à la version Go) :
//   /                    mois en cours + 5 suivants
//   /Claire              idem, avec "Claire" en titre
//   /2014                janvier à juin 2014
//   /2014/04             avril à septembre 2014
//   /Claire/2014         janvier à juin 2014, titré
//   /Claire/2014/04      avril à septembre 2014, titré
var Calendrier = (function () {
	// Initiales des jours, indexées par getDay(). Les classes J_<initiale>
	// (J_S samedi, J_D dimanche, reprises par le CSS) suivent toujours le
	// français ; seul le texte affiché suit la langue (langue.js).
	var t = Langue.t;
	var JOURS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
	var INITIALES = t(JOURS, ['S', 'M', 'T', 'W', 'T', 'F', 'S']);
	var MOIS = t(
		['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet',
			'Aout', 'Septembre', 'Octobre', 'Novembre', 'Decembre'],
		['January', 'February', 'March', 'April', 'May', 'June', 'July',
			'August', 'September', 'October', 'November', 'December']);

	// setFullYear plutôt que new Date(y, ...) : ce dernier lit 0-99 comme 1900-1999.
	// Le mois (0-11) et le jour débordent normalement sur les unités voisines.
	function date(y, m, d) {
		var x = new Date(2000, 0, 1);
		x.setFullYear(y, m, d);
		return x;
	}

	function pad(n, w) {
		var s = String(n);
		while (s.length < w) { s = '0' + s; }
		return s;
	}

	function ddmmyyyy(d) {
		return pad(d.getDate(), 2) + pad(d.getMonth() + 1, 2) + pad(d.getFullYear(), 4);
	}

	function semaineISO(d) {
		var t = new Date(0);
		t.setUTCFullYear(d.getFullYear(), d.getMonth(), d.getDate());
		t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7)); // jeudi de la semaine
		var debut = new Date(0);
		debut.setUTCFullYear(t.getUTCFullYear(), 0, 1);
		return Math.ceil(((t - debut) / 86400000 + 1) / 7);
	}

	// Dimanche de Pâques, calendrier grégorien (algorithme de Meeus/Jones/Butcher).
	function paques(y) {
		var a = y % 19, b = Math.floor(y / 100), c = y % 100;
		var d = Math.floor(b / 4), e = b % 4;
		var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
		var h = (19 * a + b - d - g + 15) % 30;
		var i = Math.floor(c / 4), k = c % 4;
		var l = (32 + 2 * e + 2 * i - h - k) % 7;
		var m = Math.floor((a + 11 * h + 22 * l) / 451);
		var mois = Math.floor((h + l - 7 * m + 114) / 31);
		var jour = ((h + l - 7 * m + 114) % 31) + 1;
		return date(y, mois - 1, jour);
	}

	// Jours fériés de l'année donnée et de la suivante, indexés par "jjmmaaaa".
	function joursFeries(annee) {
		var res = {};
		function add(d, label) { res[ddmmyyyy(d)] = label; }
		for (var y = annee; y <= annee + 1; y++) {
			var p = paques(y);
			add(date(y, 0, 1), "jour de l'an");
			add(date(y, 4, 1), 'Fête du travail');
			add(date(y, 4, 8), 'Victoire des alliés');
			add(date(y, 6, 14), 'Fête nationale');
			add(date(y, 7, 15), 'Assomption');
			add(date(y, 10, 1), 'Toussaint');
			add(date(y, 10, 11), 'Armistice');
			add(date(y, 11, 25), 'Noel');
			add(date(y, p.getMonth(), p.getDate() + 1), 'Lundi de Pâques');
			add(date(y, p.getMonth(), p.getDate() + 39), 'Ascension');
			add(date(y, p.getMonth(), p.getDate() + 50), 'Pentecôte');
		}
		return res;
	}

	function entier(s) {
		return /^[+-]?\d+$/.test(s) ? parseInt(s, 10) : NaN;
	}

	function ou(n, defaut) {
		return isNaN(n) ? defaut : n;
	}

	function decode(s) {
		try { return decodeURIComponent(s); } catch (e) { return s; }
	}

	// Écart volontaire avec la version Go : les "/" finaux sont ignorés et un
	// nombre invalide retombe sur la valeur par défaut au lieu de l'an 0.
	// date : faux si le chemin n'en contient pas (semestre du mois en cours).
	function analyserChemin(chemin, maintenant) {
		var r = { titre: '', annee: maintenant.getFullYear(), mois: maintenant.getMonth() + 1, date: true };
		var p = chemin.replace(/^\/+|\/+$/g, '');
		var s = p === '' ? [] : p.split('/');
		var n = s.length ? entier(s[0]) : NaN;

		if (s.length === 0) {
			r.date = false;
		} else if (s.length === 1) {
			if (isNaN(n)) { r.titre = decode(s[0]); r.date = false; } else { r.annee = n; r.mois = 1; }
		} else if (s.length === 2) {
			if (isNaN(n)) {
				r.titre = decode(s[0]);
				r.annee = ou(entier(s[1]), r.annee);
				r.mois = 1;
			} else {
				r.annee = n;
				r.mois = ou(entier(s[1]), 1);
			}
		} else if (s.length === 3) {
			r.titre = decode(s[0]);
			r.annee = ou(entier(s[1]), r.annee);
			r.mois = ou(entier(s[2]), 1);
		}
		return r;
	}

	function construire(chemin, maintenant) {
		var q = analyserChemin(chemin, maintenant);
		var debut = date(q.annee, q.mois - 1, 1);
		var y = debut.getFullYear(), m = debut.getMonth();
		// Chemin du semestre affiché (decalage 0), précédent (-6) ou suivant
		// (+6), pour un titre donné. Le semestre affiché garde un chemin sans
		// date s'il n'en avait pas, sauf titre numérique (il serait lu comme
		// une année).
		function lien(titre, decalage) {
			var prefixe = titre ? encodeURIComponent(titre) : '';
			if (decalage === 0 && !q.date && isNaN(entier(titre))) { return '/' + prefixe; }
			var d = date(y, m + decalage, 1);
			return '/' + (prefixe ? prefixe + '/' : '') + pad(d.getFullYear(), 4) + '/' + pad(d.getMonth() + 1, 2);
		}

		var html = '';
		for (var i = 0; i < 6; i++) {
			var premier = date(y, m + i, 1);
			html += '<div class="mois"><div class="nom_mois" contenteditable data-mois="' + pad(premier.getMonth() + 1, 2) + pad(premier.getFullYear(), 4) + '">' + MOIS[premier.getMonth()] + '</div>';
			for (var d = premier; d.getMonth() === premier.getMonth(); d = date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
				var l = JOURS[d.getDay()], id = ddmmyyyy(d);
				html += '<div class="jour J_' + l + '" id="j-' + id + '">' +
					'<div class="numero_jour">' + pad(d.getDate(), 2) + '</div>' +
					'<div class="nom_jour">' + INITIALES[d.getDay()] + '</div>' +
					'<div class="infos_jour">' +
					'<div contenteditable data-jour="' + id + '">&nbsp;</div>' +
					// n° de semaine ISO, affiché sur le mardi
					(d.getDay() === 2 ? '<div class="numero_semaine">' + pad(semaineISO(d), 2) + '</div>' : '') +
					'</div></div>';
			}
			html += '</div>';
		}

		return {
			titre: q.titre,
			anneeDebut: y,
			anneeFin: date(y, m + 5, 1).getFullYear(),
			lien: lien,
			html: html,
			feries: joursFeries(y)
		};
	}

	var courant; // semestre affiché (résultat de construire)
	function $id(id) { return document.getElementById(id); }

	function majLiens(titre) {
		$id('precedent').href = courant.lien(titre, -6);
		$id('suivant').href = courant.lien(titre, 6);
	}

	function majUrl(chemin) {
		$id('url').textContent = '♥ ' + window.location.origin + decode(chemin);
	}

	// Entête et jours du semestre désigné par l'URL, sans personnalisation.
	function dessiner() {
		var c = courant = construire(window.location.pathname, new Date());
		document.title = t('Calendrier semestriel ', 'Half-year calendar ') + c.anneeDebut;
		$id('annee').textContent = c.anneeDebut + (c.anneeFin !== c.anneeDebut ? '-' + c.anneeFin + ' ' : '');
		majUrl(window.location.pathname);
		majLiens(c.titre);
		$id('titre').textContent = c.titre;
		$id('calendrier').innerHTML = c.html;
	}

	function poserFeries() { jourSetCustomization(courant.feries, true); }

	// Doit s'exécuter dans le <body>, après #calendrier et après le chargement de
	// detailsjour.js : son handler ready (annotations du localStorage) passe avant
	// celui des jours fériés, qui ont le dernier mot comme dans la version Go.
	function afficher() {
		[['precedent', t('Semestre précédent', 'Previous half-year')], ['suivant', t('Semestre suivant', 'Next half-year')]].forEach(function (n) {
			$id(n[0]).title = n[1];
			$id(n[0]).setAttribute('aria-label', n[1]);
		});
		dessiner();

		// Titre saisi : reporté dans l'URL (sans entrée d'historique), dans
		// l'URL affichée et dans les liens de navigation. Une seule ligne.
		var titre = $id('titre');
		titre.addEventListener('input', function () {
			var t = titre.textContent.trim(), p = courant.lien(t, 0);
			history.replaceState(null, '', p);
			majUrl(p);
			majLiens(t);
		});
		titre.addEventListener('keydown', function (e) {
			if (e.key === 'Enter') { e.preventDefault(); titre.blur(); }
		});
		$(document).ready(function () {
			poserFeries();
			brancherNavigation();
		});
	}

	// Changement de semestre sans recharger la page, donc sans requête. Les
	// flèches restent de vrais liens : un clic modifié (nouvel onglet) suit son
	// cours normal, de même que le clic simple si pushState est refusé.
	function brancherNavigation() {
		['precedent', 'suivant'].forEach(function (id) {
			$id(id).addEventListener('click', function (e) {
				if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) { return; }
				quitterSaisie(); // avant pushState : la saisie concerne le semestre quitté
				try { history.pushState(null, '', this.href); } catch (err) { return; }
				e.preventDefault();
				changerSemestre();
			});
		});
		// boutons Précédent et Suivant du navigateur
		window.addEventListener('popstate', function () {
			quitterSaisie();
			changerSemestre();
		});
	}

	// Termine une saisie en cours dans la page. Les liens gardent le focus :
	// au clavier, on enchaîne les semestres avec Entrée.
	function quitterSaisie() {
		var a = document.activeElement;
		if (a && document.body.contains(a) && a.matches('[contenteditable], input')) { a.blur(); }
	}

	// Les écouteurs sont posés sur #calendrier, qui est conservé ; seul son
	// contenu est refait. noir-et-blanc.js observe ce contenu et suit seul.
	function changerSemestre() {
		dessiner();
		jourPersonnaliser();
		Periodes.changerSemestre();
		poserFeries();
		// ferme la palette du clic droit et refait la mise à l'échelle
		// (index.html) : la légende noir et blanc change la hauteur de la page
		window.dispatchEvent(new Event('resize'));
	}

	return {
		afficher: afficher,
		construire: construire,
		analyserChemin: analyserChemin,
		joursFeries: joursFeries,
		semaineISO: semaineISO
	};
})();
