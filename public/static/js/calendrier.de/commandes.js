// Palette de commandes, ouverte par Actions, Cmd+Maj+P (macOS) ou Ctrl+Maj+P : un
// champ de recherche et la liste des commandes qui y répondent. Flèches pour
// choisir, Entrée ou clic pour exécuter, Échap pour fermer.
//
// Une commande peut proposer un second choix dans la même palette (format
// d'export, mode d'import) par Commandes.proposer, ou demander une saisie
// (titre) par Commandes.saisir.
//
// Commandes : exporter et importer le calendrier, en JSON ou en iCalendar
// (ical.js), imprimer ou enregistrer en PDF (dialogue du navigateur, print.css),
// définir le titre, réinitialiser le calendrier. Les autres modules ajoutent les
// leurs par Commandes.ajouter (choix du rendu d'impression, noir-et-blanc.js ;
// liste des périodes, periodes.js).
//
// Format du fichier JSON (version 1). Les dates sont au format ISO, découplées
// des identifiants internes (jjmmaaaa, mmaaaa, aaaammjj) :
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
// Import : le format se reconnaît au contenu (BEGIN:VCALENDAR, sinon JSON),
// puis la palette demande le mode, et la page est rechargée :
//   - Ajouter : les jours, libellés de mois et le titre présents dans le
//     fichier remplacent les existants, texte et couleur d'un jour
//     séparément ; les périodes s'ajoutent (periodes.js fusionne au
//     chargement celles de même couleur et même libellé qui se touchent) ;
//     un titre vide ou absent ne remplace pas le titre en cours ;
//   - Remplacer : toutes les personnalisations sont effacées (comme
//     Réinitialiser) puis remplacées par le fichier ; le titre aussi pour un
//     JSON, jamais pour un iCalendar, qui n'en porte pas.
// Les entrées invalides du fichier sont ignorées ; un JSON d'un autre format
// ou d'une version ultérieure est refusé.
var Commandes = (function () {
	'use strict';

	var FORMAT = 'calendrier.de';
	var VERSION = 1;

	var t = Langue.t;

	var COMMANDES = [
		{ libelle: t('Exporter (JSON ou iCalendar)', 'Export (JSON or iCalendar)'), action: choisirExport },
		{ libelle: t('Importer (JSON ou iCalendar)', 'Import (JSON or iCalendar)'), action: choisirFichier },
		{ libelle: t('Imprimer ou enregistrer en PDF', 'Print or save as PDF'), action: choisirImpression },
		{ libelle: t('Définir le titre', 'Set title'), action: definirTitre },
		{ libelle: t('Réinitialiser le calendrier', 'Reset calendar'), action: reinitialiser, danger: true }
	];

	var pal, champ, entete, liste, fichier;
	var bouton, aide;
	var CLE_AIDE = 'aideActionsFermee';
	var source = COMMANDES, visibles = [], actif = 0, focusPrec = null;
	var saisie = null; // fonction de validation tant qu'une saisie est ouverte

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
		var jours = {}, mois = {}, donnees = Stockage.donnees();
		Object.entries(donnees.jourdetails).forEach(function ([id, texte]) {
			if (/^\d{8}$/.test(id) && !blanc(texte)) { (jours[isoJour(id)] = jours[isoJour(id)] || {}).texte = texte; }
		});
		Object.entries(donnees.jourcouleurs).forEach(function ([id, nom]) {
			if (/^\d{8}$/.test(id) && couleurHex(nom)) { (jours[isoJour(id)] = jours[isoJour(id)] || {}).couleur = nom; }
		});
		Object.entries(donnees.moislibelles).forEach(function ([id, libelle]) {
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
		try { d = JSON.parse(texte); } catch (e) { throw new Error(t("Ce fichier n'est pas du JSON valide.", 'This file is not valid JSON.')); }
		if (!objet(d) || d.format !== FORMAT) {
			throw new Error(t("Ce fichier n'est pas une configuration de calendrier.", 'This file is not a calendar configuration.'));
		}
		if (typeof d.version !== 'number' || d.version > VERSION) {
			throw new Error(t('Version de configuration non prise en charge : ', 'Unsupported configuration version: ') + d.version + '.');
		}
		var r = { format: 'JSON', titre: typeof d.titre === 'string' ? d.titre.trim() : '', jourdetails: {}, jourcouleurs: {}, moislibelles: {}, jourbandes: [] };
		if (objet(d.jours)) {
			Object.entries(d.jours).forEach(function ([iso, j]) {
				if (!RE_JOUR.test(iso) || !objet(j)) { return; }
				if (typeof j.texte === 'string' && !blanc(j.texte)) { r.jourdetails[idJour(iso)] = j.texte; }
				if (couleurHex(j.couleur)) { r.jourcouleurs[idJour(iso)] = j.couleur; }
			});
		}
		if (objet(d.mois)) {
			Object.entries(d.mois).forEach(function ([iso, libelle]) {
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

	// nom de fichier : caractères interdits sous Windows ou macOS remplacés
	function nomFichier(titre, extension) {
		titre = titre.replace(/[\\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\s+/g, ' ');
		return t('calendrier', 'calendar') + (titre ? ' ' + titre : '') + ' ' + aujourdhui() + '.' + extension;
	}

	// Le téléchargement exige un geste de l'utilisateur : appelé depuis
	// l'Entrée ou le clic qui exécute le choix.
	function telecharger(nom, contenu, type) {
		var url = URL.createObjectURL(new Blob([contenu], { type: type }));
		var a = document.createElement('a');
		a.href = url;
		a.download = nom;
		document.documentElement.appendChild(a);
		a.click();
		a.remove();
		setTimeout(function () { URL.revokeObjectURL(url); }, 0);
	}

	function choisirExport() {
		proposer({ titre: t('Exporter le calendrier', 'Export calendar') }, [
			{ libelle: 'JSON', detail: t('Tout le calendrier, réimportable à l\'identique', 'The whole calendar, re-importable as is'), action: exporterJSON },
			{ libelle: 'iCalendar (.ics)', detail: t('Jours annotés et périodes, pour un agenda', 'Annotated days and periods, for a calendar app'), action: exporterICal }
		]);
	}

	function exporterJSON() {
		var donnees = exporterDonnees();
		telecharger(nomFichier(donnees.titre, 'json'), JSON.stringify(donnees, null, 2) + '\n', 'application/json');
	}

	function exporterICal() {
		var jours = {}, donnees = Stockage.donnees();
		Object.entries(donnees.jourdetails).forEach(function ([id, texte]) {
			if (/^\d{8}$/.test(id) && !blanc(texte)) { jours[id] = texte; }
		});
		var titre = document.getElementById('titre').textContent.trim();
		telecharger(nomFichier(titre, 'ics'), ICal.ecrire(jours, donnees.jourcouleurs, Periodes.lister(), titre), 'text/calendar');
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
			try {
				if (ICal.estICal(texte)) { r = ICal.lire(texte); r.format = 'iCalendar'; }
				else { r = lireDonnees(texte); }
			} catch (e) { alert(e.message); return; }
			var contenu = [
				nombre(Object.keys({ ...r.jourdetails, ...r.jourcouleurs }).length, t('jour annoté', 'annotated day'), t('jours annotés', 'annotated days')),
				nombre(r.jourbandes.length, t('période', 'period'), t('périodes', 'periods')),
				nombre(Object.keys(r.moislibelles).length, t('libellé de mois', 'month label'), t('libellés de mois', 'month labels')),
				r.titre ? t('titre « ' + r.titre + ' »', 'title “' + r.titre + '”') : '',
				r.ignores ? nombre(r.ignores, t('événement récurrent ou mal daté ignoré', 'recurring or badly dated event ignored'), t('événements récurrents ou mal datés ignorés', 'recurring or badly dated events ignored')) : ''
			].filter(Boolean);
			var commun = r.format === 'JSON'
				? t('Les jours, noms de mois et le titre en commun sont remplacés', 'Days, month names and title in common are replaced')
				: t('Les jours en commun sont remplacés', 'Days in common are replaced');
			proposer({ titre: t('Importer « ' + f.name + ' »', 'Import “' + f.name + '”'), detail: r.format + ' · ' + (contenu.join(', ') || t('aucune donnée', 'no data')) }, [
				{ libelle: t('Ajouter au calendrier', 'Add to calendar'), detail: commun + t(', les périodes s\'ajoutent', ', periods are added'), action: function () { appliquer(r, true); } },
				{ libelle: t('Remplacer tout le calendrier', 'Replace the whole calendar'), detail: t('Annotations, couleurs, noms de mois et périodes actuels sont effacés', 'Current annotations, colors, month names and periods are erased'), action: function () { appliquer(r, false); } }
			]);
		}, function () {
			alert(t('Lecture du fichier impossible.', 'Unable to read the file.'));
		});
	}

	// "3 périodes", "1 période" ; rien pour 0
	function nombre(n, un, plusieurs) { return n ? n + ' ' + (n > 1 ? plusieurs : un) : ''; }

	// ajout : fusion avec l'existant (voir l'en-tête), sinon remplacement
	function appliquer(r, ajout) {
		var chemin = null;
		if (r.titre !== null && (r.titre || !ajout)) {
			try { chemin = Calendrier.cheminTitre(r.titre); }
			catch (e) {
				alert(t("Le titre importé ne peut pas être placé dans l'adresse.", 'The imported title cannot be used in the page address.'));
				return;
			}
		}

		var existant = ajout ? Stockage.lire() : Stockage.vide();
		var donnees = {
			jourdetails: { ...existant.jourdetails, ...r.jourdetails },
			jourcouleurs: { ...existant.jourcouleurs, ...r.jourcouleurs },
			moislibelles: { ...existant.moislibelles, ...r.moislibelles },
			jourbandes: existant.jourbandes.concat(r.jourbandes)
		};
		try {
			Stockage.enregistrer(donnees);
		} catch (e) {
			alert(t("Import impossible : le stockage local du navigateur n'est pas disponible ou est plein.", 'Import failed: browser storage is unavailable or full.'));
			return;
		}

		// Appliquer le titre après la sauvegarde, puis relire l'état enregistré.
		if (chemin !== null) {
			try { history.replaceState(null, '', chemin); }
			catch (e) { location.replace(chemin); return; }
		}
		location.reload();
	}

	// Le titre vit dans l'URL : l'événement input la met à jour, ainsi que
	// les liens vers les semestres voisins (calendrier.js).
	function poserTitre(t) {
		var titre = document.getElementById('titre');
		titre.textContent = t.trim();
		titre.dispatchEvent(new Event('input'));
	}

	function definirTitre() {
		saisir({
			titre: t('Définir le titre', 'Set title'),
			detail: t('Repris dans l\'adresse de la page ; laissé vide, il est retiré', 'Shown in the page address; left empty, it is removed'),
			indication: t('Titre du calendrier', 'Calendar title')
		}, document.getElementById('titre').textContent.trim(), poserTitre);
	}

	// WebKit (Safari, et les navigateurs d'iOS) peut ignorer l'orientation
	// demandée par print.css : on rappelle de choisir Paysage avant d'ouvrir le
	// dialogue. Échap annule.
	function choisirImpression() {
		if (!/^Apple/.test(navigator.vendor)) { imprimer(); return; }
		proposer({
			titre: t('Choisissez l\'orientation Paysage', 'Choose Landscape orientation'),
			detail: t('À régler dans le dialogue d\'impression : Safari peut proposer Portrait', 'Set it in the print dialog: Safari may default to Portrait')
		}, [
			{ libelle: t('Continuer vers l\'impression', 'Continue to print'), action: imprimer }
		]);
	}

	// Le navigateur propose le titre du document comme nom du fichier PDF : il
	// porte, le temps de l'impression, le titre du calendrier et le premier mois
	// affiché (« Claire - 2026-04 »).
	function imprimer() {
		var titrePage = document.title;
		var nom = document.getElementById('titre').textContent.trim() || t('Calendrier semestriel', 'Half-year calendar');
		window.addEventListener('afterprint', function () { document.title = titrePage; }, { once: true });
		document.title = nom + ' - ' + isoMois(document.querySelector('.nom_mois').dataset.mois);
		window.print();
	}

	function reinitialiser() {
		if (confirm(t('Effacer toutes les annotations, couleurs, noms de mois et périodes du calendrier ?', 'Erase all annotations, colors, month names and periods from the calendar?'))) {
			jourDeleteCustomization();
		}
	}

	// ---------- palette ----------

	// minuscules sans accents, pour une recherche tolérante
	function normaliser(s) {
		return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
	}

	// les lettres de la recherche apparaissent dans l'ordre dans le libellé
	// (« expjson » trouve « Exporter (JSON ou iCalendar) »)
	function correspond(recherche, libelle) {
		var l = normaliser(libelle), positions = [], position = -1;
		for (var i = 0; i < recherche.length; i++) {
			position = l.indexOf(recherche[i], position + 1);
			if (position === -1) { return null; }
			positions.push(position);
		}
		return positions;
	}

	function afficherLibelle(cible, libelle, positions) {
		if (!positions.length) { cible.textContent = libelle; return; }

		// Revenir au libellé d'origine en gardant les accents combinés avec leur lettre.
		var fin = 0, i = 0, morceau;
		for (var lettre of libelle.match(/[\s\S][\u0300-\u036f]*/gu)) {
			fin += normaliser(lettre).length;
			var gras = positions[i] < fin;
			while (positions[i] < fin) { i++; }
			if (!morceau || gras !== (morceau.nodeName === 'STRONG')) {
				morceau = cible.appendChild(gras ? document.createElement('strong') : document.createTextNode(''));
			}
			morceau.textContent += lettre;
		}
	}

	function masquerAide() {
		if (aide.hidden) { return; }
		aide.hidden = true;
		bouton.removeAttribute('aria-describedby');
		try { localStorage.setItem(CLE_AIDE, '1'); } catch (e) {}
	}

	function initActions() {
		bouton = document.getElementById('actions');
		var mac = /^Mac/.test(navigator.platform);
		bouton.querySelector('kbd').textContent = mac ? '⇧⌘P' : t('Ctrl+Maj+P', 'Ctrl+Shift+P');
		bouton.setAttribute('aria-keyshortcuts', mac ? 'Meta+Shift+P' : 'Control+Shift+P');
		bouton.addEventListener('click', basculer);

		aide = document.getElementById('aide-actions');
		try { if (localStorage.getItem(CLE_AIDE)) { return; } } catch (e) {}
		document.getElementById('texte-actions').textContent = t(
			'Importez, exportez ou passez en mode sombre.',
			'Import, export or switch to dark mode.'
		);
		var fermerAide = aide.querySelector('button');
		fermerAide.setAttribute('aria-label', t('Fermer l’aide', 'Dismiss tip'));
		fermerAide.addEventListener('click', function () {
			masquerAide();
			bouton.focus({ preventScroll: true });
		});
		bouton.setAttribute('aria-describedby', 'texte-actions');
		aide.hidden = false;
	}

	function basculer() {
		if (pal.hidden) { ouvrir(); } else { fermer(true); }
	}

	function creer() {
		pal = document.createElement('div');
		pal.id = 'palette-commandes';
		pal.setAttribute('role', 'dialog');
		pal.setAttribute('aria-label', t('Palette de commandes', 'Command palette'));
		pal.hidden = true;
		champ = document.createElement('input');
		champ.type = 'text';
		champ.placeholder = t('Rechercher une commande', 'Search for a command');
		champ.setAttribute('role', 'combobox');
		champ.setAttribute('aria-controls', 'palette-commandes-liste');
		champ.setAttribute('aria-expanded', 'true');
		champ.setAttribute('autocomplete', 'off');
		champ.spellcheck = false;
		liste = document.createElement('ul');
		liste.id = 'palette-commandes-liste';
		liste.setAttribute('role', 'listbox');
		// en-tête d'un second choix ; le champ, masqué, garde alors le clavier
		entete = document.createElement('div');
		entete.className = 'entete';
		entete.hidden = true;
		entete.appendChild(document.createElement('div')).className = 'titre';
		entete.appendChild(document.createElement('div')).className = 'detail';
		pal.appendChild(entete);
		pal.appendChild(champ);
		pal.appendChild(liste);
		// rattachée à <html> comme les autres popovers : hors du zoom de <body>
		document.documentElement.appendChild(pal);
		initActions();

		fichier = document.createElement('input');
		fichier.type = 'file';
		fichier.accept = '.json,.ics,application/json,text/calendar';
		fichier.hidden = true;
		fichier.addEventListener('change', function () {
			if (fichier.files.length) { importer(fichier.files[0]); }
		});
		document.documentElement.appendChild(fichier);

		champ.addEventListener('input', filtrer);
		champ.addEventListener('keydown', function (e) {
			if (saisie && e.key === 'Enter') {
				e.preventDefault();
				var valider = saisie, valeur = champ.value;
				fermer(true);
				valider(valeur);
			} else if (saisie && e.key !== 'Escape') {
				return; // flèches : déplacement dans le texte saisi
			} else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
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
			if (!pal.hidden && !pal.contains(e.target) && !bouton.contains(e.target)) { fermer(false); }
		}, true);
		window.addEventListener('blur', function () { fermer(false); });
		window.addEventListener('beforeprint', function () { fermer(false); });

		// capture : passe avant les champs éditables du calendrier
		document.addEventListener('keydown', function (e) {
			if (e.shiftKey && (e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'p' || e.key === 'P')) {
				e.preventDefault();
				e.stopPropagation();
				basculer();
			} else if (e.key === 'Escape' && !aide.hidden) {
				if (aide.contains(document.activeElement)) { bouton.focus({ preventScroll: true }); }
				masquerAide();
			}
		}, true);
	}

	function filtrer() {
		if (saisie) { return; }
		var recherche = normaliser(champ.value).replace(/\s+/g, '');
		// libellé recalculé à chaque ouverture : il peut dépendre de l'état
		visibles = source.map(function (c) {
			var libelle = typeof c.libelle === 'function' ? c.libelle() : c.libelle;
			return { libelle: libelle, positions: correspond(recherche, libelle), detail: c.detail, danger: c.danger, action: c.action };
		}).filter(function (c) { return c.positions !== null; });
		liste.innerHTML = '';
		visibles.forEach(function (c, i) {
			var li = document.createElement('li');
			li.id = 'palette-commandes-' + i;
			li.setAttribute('role', 'option');
			li.dataset.index = i;
			if (c.danger) { li.className = 'danger'; } // action destructive : surlignée en rouge
			afficherLibelle(li.appendChild(document.createElement('span')), c.libelle, c.positions);
			if (c.detail) {
				var d = li.appendChild(document.createElement('span'));
				d.className = 'detail';
				d.textContent = c.detail;
			}
			liste.appendChild(li);
		});
		if (!visibles.length) {
			var vide = document.createElement('li');
			vide.className = 'vide';
			vide.textContent = t('Aucune commande', 'No command');
			liste.appendChild(vide);
		}
		activer(0);
	}

	function activer(i) {
		actif = i;
		liste.querySelectorAll('[role="option"]').forEach(function (option, k) {
			option.setAttribute('aria-selected', k === i ? 'true' : 'false');
		});
		if (visibles.length) { champ.setAttribute('aria-activedescendant', 'palette-commandes-' + i); }
		else { champ.removeAttribute('aria-activedescendant'); }
	}

	// choix : liste proposée à la place des commandes, sous un en-tête
	// { titre, detail }
	function ouvrir(choix, tete) {
		masquerAide();
		source = choix || COMMANDES;
		saisie = null;
		pal.classList.remove('saisie');
		liste.hidden = false;
		champ.placeholder = t('Rechercher une commande', 'Search for a command');
		pal.classList.toggle('choix', !!choix);
		entete.hidden = !choix;
		entete.firstChild.textContent = choix ? tete.titre : '';
		entete.lastChild.textContent = choix ? tete.detail || '' : '';
		if (choix) { champ.setAttribute('aria-label', tete.titre); } else { champ.removeAttribute('aria-label'); }
		focusPrec = document.activeElement;
		champ.value = '';
		filtrer();
		pal.hidden = false;
		bouton.setAttribute('aria-expanded', 'true');
		champ.focus();
	}

	// rendreFocus : Échap ou raccourci, on revient au champ quitté
	function fermer(rendreFocus) {
		if (pal.hidden) { return; }
		pal.hidden = true;
		bouton.setAttribute('aria-expanded', 'false');
		saisie = null;
		if (rendreFocus && focusPrec && focusPrec.focus) { focusPrec.focus({ preventScroll: true }); }
		focusPrec = null;
	}

	function executer(i) {
		var c = visibles[i];
		if (!c) { return; }
		fermer(false);
		c.action();
	}

	// Second choix d'une commande : la palette rouvre sur ces choix
	// ({ libelle, detail facultatif, action }) sous un en-tête { titre,
	// detail facultatif }, sans champ de recherche ; Échap annule. Après un
	// sélecteur de fichier, la fenêtre peut ne pas avoir encore retrouvé le
	// focus : la palette se fermerait aussitôt (blur), on attend donc qu'elle
	// le retrouve.
	function proposer(tete, choix) {
		if (document.hasFocus()) { ouvrir(choix, tete); return; }
		window.addEventListener('focus', function () { ouvrir(choix, tete); }, { once: true });
	}

	// Saisie d'une valeur : sous l'en-tête { titre, detail, indication
	// (texte indicatif du champ) }, le champ part de "valeur" ; Entrée appelle
	// valider(texte saisi), Échap annule.
	function saisir(tete, valeur, valider) {
		ouvrir(null);
		saisie = valider;
		pal.classList.add('saisie');
		entete.hidden = false;
		entete.firstChild.textContent = tete.titre;
		entete.lastChild.textContent = tete.detail || '';
		champ.setAttribute('aria-label', tete.titre);
		champ.removeAttribute('aria-activedescendant');
		champ.placeholder = tete.indication || '';
		champ.value = valeur;
		liste.hidden = true;
		visibles = [];
		champ.select();
	}

	// commande d'un autre module, à ajouter avant l'ouverture. libelle : une
	// chaîne, ou une fonction qui le renvoie (bascule Afficher/Masquer)
	function ajouter(libelle, action) { COMMANDES.push({ libelle: libelle, action: action }); }

	return { init: creer, lireDonnees: lireDonnees, exporterDonnees: exporterDonnees, ajouter: ajouter, proposer: proposer, saisir: saisir };
})();
