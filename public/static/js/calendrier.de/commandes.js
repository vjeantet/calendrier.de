// Palette de commandes, ouverte par Cmd+Maj+P (macOS) ou Ctrl+Maj+P : un
// champ de recherche et la liste des commandes qui y répondent. Flèches pour
// choisir, Entrée ou clic pour exécuter, Échap pour fermer.
//
// Commandes : exporter et importer la configuration du calendrier dans un
// fichier JSON, réinitialiser le calendrier. Les autres modules ajoutent les
// leurs par Commandes.ajouter (choix du rendu d'impression, noir-et-blanc.js ;
// liste des périodes, periodes.js).
//
// Format du fichier (version 1). Les dates sont au format ISO, découplées
// des clés du localStorage (jjmmaaaa, mmaaaa, aaaammjj) :
//   {
//     "format": "calendrier.de",
//     "version": 1,
//     "exporteLe": "2026-12-10T14:03:00.000Z",
//     "titre": "Claire",
//     "jours": { "2026-03-12": { "texte": "Réunion", "couleur": "jaune" } },
//     "mois": { "2026-04": "Avril (congés)", "2026-11": "" },
//     "periodes": [ { "debut": "2026-03-01", "fin": "2026-03-08",
//                     "couleur": "orange", "libelle": "Astreinte" } ]
//   }
// "texte" et "couleur" sont facultatifs. Une couleur est une clé de
// COULEURS_JOUR (detailsjour.js). Un libellé de mois vide est un libellé
// effacé, pas une absence de libellé.
//
// L'import remplace toutes les personnalisations (comme Réinitialiser puis
// saisie), titre compris, puis recharge la page. Les entrées invalides du
// fichier sont ignorées ; un fichier d'un autre format ou d'une version
// ultérieure est refusé.
var Commandes = (function () {
	'use strict';

	var FORMAT = 'calendrier.de';
	var VERSION = 1;

	var COMMANDES = [
		{ libelle: 'Exporter la configuration (JSON)', action: exporter },
		{ libelle: 'Importer une configuration (JSON)', action: choisirFichier },
		{ libelle: 'Réinitialiser le calendrier', action: reinitialiser }
	];

	var pal, champ, liste, fichier;
	var visibles = [], actif = 0, focusPrec = null;

	// ---------- conversion entre le stockage et le fichier ----------

	function isoJour(id) { // "jjmmaaaa" -> "aaaa-mm-jj"
		return id.slice(4, 8) + '-' + id.slice(2, 4) + '-' + id.slice(0, 2);
	}
	function idJour(iso) { // "aaaa-mm-jj" -> "jjmmaaaa"
		return iso.slice(8, 10) + iso.slice(5, 7) + iso.slice(0, 4);
	}
	function isoMois(id) { return id.slice(2, 6) + '-' + id.slice(0, 2); }    // "mmaaaa"
	function idMois(iso) { return iso.slice(5, 7) + iso.slice(0, 4); }
	function isoCle(k) { return k.slice(0, 4) + '-' + k.slice(4, 6) + '-' + k.slice(6, 8); } // "aaaammjj"
	function cleIso(iso) { return iso.replace(/-/g, ''); }

	var RE_JOUR = /^\d{4}-\d{2}-\d{2}$/, RE_MOIS = /^\d{4}-\d{2}$/;

	// texte d'un jour non saisi : vide ou espace insécable du gabarit
	function blanc(s) { return String(s).replace(/ /g, ' ').trim() === ''; }

	function exporterDonnees() {
		var jours = {}, mois = {};
		$.each(jourdetailList, function (id, texte) {
			if (/^\d{8}$/.test(id) && !blanc(texte)) { (jours[isoJour(id)] = jours[isoJour(id)] || {}).texte = texte; }
		});
		$.each(jourCouleurList, function (id, nom) {
			if (/^\d{8}$/.test(id) && couleurHex(nom)) { (jours[isoJour(id)] = jours[isoJour(id)] || {}).couleur = nom; }
		});
		$.each(moisLibelleList, function (id, libelle) {
			if (/^\d{6}$/.test(id)) { mois[isoMois(id)] = libelle; }
		});
		return {
			format: FORMAT,
			version: VERSION,
			exporteLe: new Date().toISOString(),
			titre: document.getElementById('titre').textContent.trim(),
			jours: trier(jours),
			mois: trier(mois),
			periodes: Periodes.lister().map(function (p) {
				return { debut: isoCle(p.d), fin: isoCle(p.f), couleur: p.c, libelle: p.l };
			})
		};
	}

	// clés dans l'ordre chronologique : fichier lisible et diffable
	function trier(o) {
		var r = {};
		Object.keys(o).sort().forEach(function (k) { r[k] = o[k]; });
		return r;
	}

	function objet(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }

	// Fichier -> contenu des clés du localStorage. Lève une Error au message
	// affichable si le fichier n'est pas une configuration exploitable.
	function lireDonnees(texte) {
		var d;
		try { d = JSON.parse(texte); } catch (e) { throw new Error("Ce fichier n'est pas du JSON valide."); }
		if (!objet(d) || d.format !== FORMAT) {
			throw new Error("Ce fichier n'est pas une configuration de calendrier.");
		}
		if (typeof d.version !== 'number' || d.version > VERSION) {
			throw new Error('Version de configuration non prise en charge : ' + d.version + '.');
		}
		var r = { titre: typeof d.titre === 'string' ? d.titre.trim() : '', jourdetails: {}, jourcouleurs: {}, moislibelles: {}, jourbandes: [] };
		if (objet(d.jours)) {
			$.each(d.jours, function (iso, j) {
				if (!RE_JOUR.test(iso) || !objet(j)) { return; }
				if (typeof j.texte === 'string' && !blanc(j.texte)) { r.jourdetails[idJour(iso)] = j.texte; }
				if (couleurHex(j.couleur)) { r.jourcouleurs[idJour(iso)] = j.couleur; }
			});
		}
		if (objet(d.mois)) {
			$.each(d.mois, function (iso, libelle) {
				if (RE_MOIS.test(iso) && typeof libelle === 'string') { r.moislibelles[idMois(iso)] = libelle.trim(); }
			});
		}
		if (Array.isArray(d.periodes)) {
			d.periodes.forEach(function (p) {
				if (!objet(p) || !RE_JOUR.test(p.debut) || !RE_JOUR.test(p.fin) || p.debut > p.fin || !couleurHex(p.couleur)) { return; }
				r.jourbandes.push({ c: p.couleur, l: typeof p.libelle === 'string' ? p.libelle.trim() : '', d: cleIso(p.debut), f: cleIso(p.fin) });
			});
		}
		return r;
	}

	// ---------- commandes ----------

	function aujourdhui() {
		var d = new Date(), m = d.getMonth() + 1, j = d.getDate();
		return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (j < 10 ? '0' : '') + j;
	}

	function exporter() {
		var donnees = exporterDonnees();
		// caractères interdits dans un nom de fichier sous Windows ou macOS
		var titre = donnees.titre.replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ');
		var nom = 'calendrier' + (titre ? ' ' + titre : '') + ' ' + aujourdhui() + '.json';
		var url = URL.createObjectURL(new Blob([JSON.stringify(donnees, null, 2) + '\n'], { type: 'application/json' }));
		var a = document.createElement('a');
		a.href = url;
		a.download = nom;
		document.documentElement.appendChild(a);
		a.click();
		a.remove();
		setTimeout(function () { URL.revokeObjectURL(url); }, 0);
	}

	// Le sélecteur de fichier exige un geste de l'utilisateur : appelé
	// directement depuis l'Entrée ou le clic qui exécute la commande.
	function choisirFichier() {
		fichier.value = '';
		fichier.click();
	}

	function importer(f) {
		f.text().then(function (texte) {
			var r;
			try { r = lireDonnees(texte); } catch (e) { alert(e.message); return; }
			var nbJours = Object.keys($.extend({}, r.jourdetails, r.jourcouleurs)).length;
			var resume = nbJours + ' jour(s) annoté(s) ou colorié(s), ' +
				Object.keys(r.moislibelles).length + ' libellé(s) de mois, ' +
				r.jourbandes.length + ' période(s)' + (r.titre ? ', titre « ' + r.titre + ' »' : ', sans titre');
			if (!confirm('Remplacer toutes les annotations, couleurs, noms de mois, périodes et le titre par ceux de « ' + f.name + ' » ?\n\n' + resume)) { return; }
			try {
				['jourdetails', 'jourcouleurs', 'moislibelles', 'jourbandes'].forEach(function (cle) {
					if ($.isEmptyObject(r[cle])) { localStorage.removeItem(cle); }
					else { localStorage.setItem(cle, JSON.stringify(r[cle])); }
				});
			} catch (e) {
				alert("Import impossible : le stockage local du navigateur n'est pas disponible.");
				return;
			}
			// le titre vit dans l'URL : l'événement input la met à jour
			// (calendrier.js), le rechargement relit ensuite le stockage
			var titre = document.getElementById('titre');
			titre.textContent = r.titre;
			titre.dispatchEvent(new Event('input'));
			location.reload();
		}, function () {
			alert('Lecture du fichier impossible.');
		});
	}

	function reinitialiser() {
		if (confirm('Effacer toutes les annotations, couleurs, noms de mois et périodes du calendrier ?')) {
			jourDeleteCustomization();
		}
	}

	// ---------- palette ----------

	// minuscules sans accents, pour une recherche tolérante
	function normaliser(s) {
		return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
	}

	// les lettres de la recherche apparaissent dans l'ordre dans le libellé
	// (« expjson » trouve « Exporter la configuration (JSON) »)
	function correspond(recherche, libelle) {
		var q = normaliser(recherche).replace(/\s+/g, ''), l = normaliser(libelle), i = 0;
		for (var k = 0; k < l.length && i < q.length; k++) { if (l[k] === q[i]) { i++; } }
		return i === q.length;
	}

	function creer() {
		pal = document.createElement('div');
		pal.id = 'palette-commandes';
		pal.setAttribute('role', 'dialog');
		pal.setAttribute('aria-label', 'Palette de commandes');
		pal.hidden = true;
		champ = document.createElement('input');
		champ.type = 'text';
		champ.placeholder = 'Rechercher une commande';
		champ.setAttribute('role', 'combobox');
		champ.setAttribute('aria-controls', 'palette-commandes-liste');
		champ.setAttribute('aria-expanded', 'true');
		champ.setAttribute('autocomplete', 'off');
		champ.spellcheck = false;
		liste = document.createElement('ul');
		liste.id = 'palette-commandes-liste';
		liste.setAttribute('role', 'listbox');
		pal.appendChild(champ);
		pal.appendChild(liste);
		// rattachée à <html> comme les autres popovers : hors du zoom de <body>
		document.documentElement.appendChild(pal);

		fichier = document.createElement('input');
		fichier.type = 'file';
		fichier.accept = '.json,application/json';
		fichier.hidden = true;
		fichier.addEventListener('change', function () {
			if (fichier.files.length) { importer(fichier.files[0]); }
		});
		document.documentElement.appendChild(fichier);

		champ.addEventListener('input', filtrer);
		champ.addEventListener('keydown', function (e) {
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
				e.preventDefault();
				if (visibles.length) { activer((actif + (e.key === 'ArrowDown' ? 1 : -1) + visibles.length) % visibles.length); }
			} else if (e.key === 'Enter') {
				e.preventDefault();
				executer(actif);
			} else if (e.key === 'Escape') {
				e.preventDefault();
				fermer(true);
			}
		});
		liste.addEventListener('mousemove', function (e) {
			var li = e.target.closest('li');
			if (li) { activer(+li.dataset.index); }
		});
		// mousedown et non click : le champ garde le focus
		liste.addEventListener('mousedown', function (e) {
			e.preventDefault();
			var li = e.target.closest('li');
			if (li) { executer(+li.dataset.index); }
		});
		document.addEventListener('mousedown', function (e) {
			if (!pal.hidden && !pal.contains(e.target)) { fermer(false); }
		}, true);
		window.addEventListener('blur', function () { fermer(false); });
		window.addEventListener('beforeprint', function () { fermer(false); });

		// capture : passe avant les champs éditables du calendrier
		document.addEventListener('keydown', function (e) {
			if (e.shiftKey && (e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'p' || e.key === 'P')) {
				e.preventDefault();
				e.stopPropagation();
				if (pal.hidden) { ouvrir(); } else { fermer(true); }
			}
		}, true);
	}

	function filtrer() {
		// libellé recalculé à chaque ouverture : il peut dépendre de l'état
		visibles = COMMANDES.map(function (c) {
			return { libelle: typeof c.libelle === 'function' ? c.libelle() : c.libelle, action: c.action };
		}).filter(function (c) { return correspond(champ.value, c.libelle); });
		liste.innerHTML = '';
		visibles.forEach(function (c, i) {
			var li = document.createElement('li');
			li.id = 'palette-commandes-' + i;
			li.setAttribute('role', 'option');
			li.dataset.index = i;
			li.textContent = c.libelle;
			liste.appendChild(li);
		});
		if (!visibles.length) {
			var vide = document.createElement('li');
			vide.className = 'vide';
			vide.textContent = 'Aucune commande';
			liste.appendChild(vide);
		}
		activer(0);
	}

	function activer(i) {
		actif = i;
		$(liste).children('[role="option"]').each(function (k) {
			this.setAttribute('aria-selected', k === i ? 'true' : 'false');
		});
		if (visibles.length) { champ.setAttribute('aria-activedescendant', 'palette-commandes-' + i); }
		else { champ.removeAttribute('aria-activedescendant'); }
	}

	function ouvrir() {
		focusPrec = document.activeElement;
		champ.value = '';
		filtrer();
		pal.hidden = false;
		champ.focus();
	}

	// rendreFocus : Échap ou raccourci, on revient au champ quitté
	function fermer(rendreFocus) {
		if (pal.hidden) { return; }
		pal.hidden = true;
		if (rendreFocus && focusPrec && focusPrec.focus) { focusPrec.focus({ preventScroll: true }); }
		focusPrec = null;
	}

	function executer(i) {
		var c = visibles[i];
		if (!c) { return; }
		fermer(false);
		c.action();
	}

	// commande d'un autre module, à ajouter avant l'ouverture. libelle : une
	// chaîne, ou une fonction qui le renvoie (bascule Afficher/Masquer)
	function ajouter(libelle, action) { COMMANDES.push({ libelle: libelle, action: action }); }

	return { init: creer, lireDonnees: lireDonnees, exporterDonnees: exporterDonnees, ajouter: ajouter };
})();

$(document).ready(Commandes.init);
