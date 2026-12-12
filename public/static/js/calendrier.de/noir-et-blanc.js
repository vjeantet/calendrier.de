// Rendus noir et blanc, pour une imprimante laser monochrome. Choisis dans la
// palette de commandes (commandes.js) :
//   trames      fond de jour : un motif par couleur ; bandes : un style de
//               trait par couleur (13 couleurs pour 7 styles, donc partagés)
//   etiquettes  aucun aplat ; fond de jour : un symbole par couleur ;
//               bandes noires portant leur libellé à la verticale
//   legende     fond de jour : 3 niveaux de gris ; bandes repérées par une
//               lettre, reprise avec libellé et dates en pied de page
//
// Le mode vaut pour l'écran, passé en niveaux de gris pour montrer ce que
// rendra l'imprimante, et pour l'impression. Il est enregistré dans le
// localStorage "impression" (absent : couleur). Il n'est ni exporté ni
// effacé par Réinitialiser : c'est une préférence d'affichage, pas le
// contenu du calendrier.
//
// Le CSS (noir-et-blanc.css) s'appuie sur la classe nb-<mode> de <html> et
// sur data-c (clé de COULEURS_JOUR) que detailsjour.js et periodes.js posent
// sur les jours coloriés et les bandes. Ce module ajoute les libellés et les
// lettres, un par segment de période : une période coupée par un changement
// de mois a un segment par mois. Ils sont refaits chaque fois que
// periodes.js redessine les bandes.
var NoirEtBlanc = (function () {
	'use strict';

	var CLE = 'impression';
	var t = Langue.t;
	var MODES = [
		{ cle: '', libelle: t('Impression : couleur', 'Print: color') },
		{ cle: 'trames', libelle: t('Impression noir et blanc : trames', 'Black and white print: patterns') },
		{ cle: 'etiquettes', libelle: t('Impression noir et blanc : étiquettes', 'Black and white print: labels') },
		{ cle: 'legende', libelle: t('Impression noir et blanc : gris et légende', 'Black and white print: greys and legend') }
	];

	var mode = lire();
	var cal, legende, obs;

	function connu(m) { return MODES.some(function (x) { return x.cle === m; }); }

	function lire() {
		var m = null;
		try { m = localStorage.getItem(CLE); } catch (e) {}
		return connu(m) ? m : '';
	}

	function poserClasses() {
		var h = document.documentElement;
		MODES.forEach(function (m) { if (m.cle) { h.classList.toggle('nb-' + m.cle, m.cle === mode); } });
		h.classList.toggle('nb', mode !== '');
	}

	function choisir(m) {
		mode = m;
		try {
			if (m) { localStorage.setItem(CLE, m); } else { localStorage.removeItem(CLE); }
		} catch (e) {}
		poserClasses();
		reperer();
		// la légende change la hauteur de la page : index.html refait la mise à l'échelle
		window.dispatchEvent(new Event('resize'));
	}

	// lettre du n-ième segment repéré (au-delà de Z, un nombre : rare)
	function lettre(n) { return n < 26 ? String.fromCharCode(65 + n) : String(n + 1); }

	function span(cls, texte) {
		var e = document.createElement('span');
		e.className = cls;
		e.textContent = texte;
		return e;
	}

	// Libellés (etiquettes) ou lettres et légende (legende), posés dans le
	// premier jour de chaque segment, au droit du rail de la bande. Observateur
	// coupé pendant ce temps : nos ajouts ne doivent pas relancer reperer().
	function reperer() {
		obs.disconnect();
		$(cal).find('.nb-etiquette, .nb-lettre').remove();
		legende.textContent = '';
		if (mode === 'etiquettes' || mode === 'legende') {
			var periodes = Periodes.lister(), lettres = {}, ordre = [];
			$(cal).find('.mois').each(function () {
				var segs = {};
				$(this).find('.bande').each(function () {
					var i = this.dataset.periode;
					this.classList.toggle('sans-libelle', !periodes[i].l);
					if (segs[i]) { segs[i].n++; } else { segs[i] = { bande: this, n: 1 }; }
				});
				$.each(segs, function (i, s) {
					var rail = ' ' + /rail-\d/.exec(s.bande.className)[0];
					var e;
					if (mode === 'etiquettes') {
						if (!periodes[i].l) { return; }
						e = span('nb-etiquette' + rail + (s.bande.classList.contains('debut') ? ' debut' : ''), periodes[i].l);
						e.style.setProperty('--jours', s.n);
					} else {
						if (!(i in lettres)) { lettres[i] = lettre(ordre.length); ordre.push(i); }
						e = span('nb-lettre' + rail, lettres[i]);
					}
					s.bande.parentNode.appendChild(e);
				});
			});
			ordre.forEach(function (i) {
				var p = periodes[i], li = document.createElement('span');
				li.appendChild(span('lettre', lettres[i]));
				li.appendChild(span('libelle', p.l || t('(sans libellé)', '(no label)')));
				li.appendChild(span('dates', Periodes.libelleDates(p)));
				legende.appendChild(li);
			});
		}
		obs.observe(cal, { childList: true, subtree: true });
	}

	function init() {
		cal = document.getElementById('calendrier');
		if (!cal) { return; }
		legende = document.createElement('div');
		legende.id = 'legende-periodes';
		cal.after(legende);
		// un dessin des bandes (periodes.js) est synchrone : ses mutations
		// arrivent en un seul appel
		obs = new MutationObserver(reperer);
		reperer();
	}

	// dès le chargement du script (dans <head>) : pas d'affichage en couleur
	// avant le passage en noir et blanc
	poserClasses();
	MODES.forEach(function (m) {
		Commandes.ajouter(m.libelle, function () { choisir(m.cle); });
	});
	// après Periodes.init : les bandes sont dessinées
	$(document).ready(init);

	return { choisir: choisir };
})();
