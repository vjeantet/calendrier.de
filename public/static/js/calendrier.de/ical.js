// Conversion entre le calendrier et le format iCalendar (RFC 5545), pour
// l'import et l'export de la palette de commandes (commandes.js).
//
// Lecture : chaque VEVENT devient
//   - une période s'il couvre plusieurs jours, ou s'il porte
//     X-CALENDRIER-DE-PERIODE (période d'un jour exportée par ce site) ;
//     libellé = SUMMARY, couleur = X-CALENDRIER-DE-COULEUR, sinon bleu ;
//   - sinon le texte du jour (SUMMARY ; plusieurs événements le même jour
//     sont joints par " · ") et son fond si X-CALENDRIER-DE-COULEUR.
// Une date avec heure en UTC (suffixe Z) est ramenée au jour local ; une
// heure avec TZID ou flottante est prise telle quelle (le TZID est ignoré).
// DTEND est exclusif : un événement d'une journée finit le lendemain à 0 h.
// Sont ignorés et comptés : les événements récurrents (RRULE, RDATE), sans
// DTSTART ou mal datés. Les événements annulés sont ignorés sans compte.
//
// Écriture : un événement d'une journée par jour annoté (avec sa couleur en
// X-CALENDRIER-DE-COULEUR) et un événement par période. Les jours seulement
// coloriés, sans texte, et les libellés de mois ne sont pas exportés : le
// format JSON est le seul complet.
var ICal = (function () {
	'use strict';

	var COULEUR = 'bleu'; // période sans couleur dans le fichier
	var UTF8 = new TextEncoder();
	var X_COULEUR = 'X-CALENDRIER-DE-COULEUR', X_PERIODE = 'X-CALENDRIER-DE-PERIODE';

	function pad(n) { return (n < 10 ? '0' : '') + n; }
	function cle(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); } // "aaaammjj"
	function versDate(k) { return new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6, 8)); }
	function decaler(k, n) { var d = versDate(k); d.setDate(d.getDate() + n); return cle(d); }
	function idJour(k) { return k.slice(6, 8) + k.slice(4, 6) + k.slice(0, 4); }  // -> "jjmmaaaa"
	function cleJour(id) { return id.slice(4, 8) + id.slice(2, 4) + id.slice(0, 2); }

	// ---------- lecture ----------

	// "NOM;PARAM=...:valeur" ; un ':' entre guillemets appartient aux paramètres
	function propriete(ligne) {
		var guillemets = false;
		for (var i = 0; i < ligne.length; i++) {
			var c = ligne[i];
			if (c === '"') { guillemets = !guillemets; }
			else if (c === ':' && !guillemets) {
				var tete = ligne.slice(0, i);
				return { nom: tete.split(';')[0].toUpperCase(), params: tete.toUpperCase(), valeur: ligne.slice(i + 1) };
			}
		}
		return null;
	}

	function texte(v) {
		return v.replace(/\\([\\;,nN])/g, function (m, c) { return c === 'n' || c === 'N' ? ' ' : c; })
			.replace(/\s+/g, ' ').trim();
	}

	// { date, heure } : heure vrai pour une date avec heure (DATE-TIME)
	function instant(p) {
		var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(p.valeur.trim());
		if (!m) { return null; }
		if (!m[4]) { return { date: new Date(+m[1], +m[2] - 1, +m[3]), heure: false }; }
		var d = m[7] ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]))
			: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
		return { date: d, heure: true };
	}

	// DURATION en millisecondes (jours, semaines, heures, minutes, secondes)
	function duree(v) {
		var m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
		if (!m) { return null; }
		return ((+(m[1] || 0) * 7 + +(m[2] || 0)) * 86400 + +(m[3] || 0) * 3600 + +(m[4] || 0) * 60 + +(m[5] || 0)) * 1000;
	}

	// dernier jour inclus d'un événement qui finit à "fin" (exclusif)
	function dernierJour(fin) {
		var minuit = fin.date.getHours() === 0 && fin.date.getMinutes() === 0 && fin.date.getSeconds() === 0;
		return minuit ? decaler(cle(fin.date), -1) : cle(fin.date);
	}

	function evenements(src) {
		var lignes = src.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
		var liste = [], ev = null, imbrique = 0;
		lignes.forEach(function (l) {
			var p = propriete(l);
			if (!p) { return; }
			var v = p.valeur.trim().toUpperCase();
			if (p.nom === 'BEGIN' && v === 'VEVENT' && !ev) { ev = {}; imbrique = 0; }
			else if (ev && p.nom === 'BEGIN') { imbrique++; }          // VALARM...
			else if (ev && p.nom === 'END' && imbrique) { imbrique--; }
			else if (ev && p.nom === 'END' && v === 'VEVENT') { liste.push(ev); ev = null; }
			else if (ev && !imbrique && !(p.nom in ev)) { ev[p.nom] = p; }
		});
		return liste;
	}

	// Lève une Error au message affichable si rien n'est exploitable.
	function lire(src) {
		var r = { titre: null, jourdetails: {}, jourcouleurs: {}, moislibelles: {}, jourbandes: [], ignores: 0 };
		var evts = evenements(src);
		evts.forEach(function (ev) {
			if (ev.STATUS && texte(ev.STATUS.valeur).toUpperCase() === 'CANCELLED') { return; }
			var debut = ev.DTSTART && instant(ev.DTSTART);
			if (!debut || ev.RRULE || ev.RDATE) { r.ignores++; return; }
			var d = cle(debut.date), f = d, fin;
			if (ev.DTEND && (fin = instant(ev.DTEND))) {
				f = fin.heure ? dernierJour(fin) : decaler(cle(fin.date), -1);
			} else if (ev.DURATION && duree(ev.DURATION.valeur) !== null) {
				var ms = duree(ev.DURATION.valeur);
				f = debut.heure ? dernierJour({ date: new Date(debut.date.getTime() + ms) })
					: decaler(d, Math.max(Math.round(ms / 864e5), 1) - 1);
			}
			if (f < d) { f = d; }
			var libelle = ev.SUMMARY ? texte(ev.SUMMARY.valeur) : '';
			var couleur = ev[X_COULEUR] && texte(ev[X_COULEUR].valeur).toLowerCase();
			if (!couleurHex(couleur)) { couleur = null; }
			if (f > d || ev[X_PERIODE]) {
				r.jourbandes.push({ c: couleur || COULEUR, l: libelle, d: d, f: f });
				return;
			}
			var id = idJour(d);
			if (libelle) { r.jourdetails[id] = r.jourdetails[id] ? r.jourdetails[id] + ' · ' + libelle : libelle; }
			if (couleur) { r.jourcouleurs[id] = couleur; }
		});
		if (!evts.length) { throw new Error(Langue.t('Aucun événement dans ce fichier iCalendar.', 'No event in this iCalendar file.')); }
		if (!Object.keys(r.jourdetails).length && !Object.keys(r.jourcouleurs).length && !r.jourbandes.length) {
			throw new Error(Langue.t('Aucun événement exploitable dans ce fichier iCalendar (' + r.ignores + ' ignoré(s)).', 'No usable event in this iCalendar file (' + r.ignores + ' ignored).'));
		}
		return r;
	}

	// ---------- écriture ----------

	function echapper(s) { return String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n'); }

	// lignes de 75 octets au plus (UTF-8), suite précédée d'une espace
	function plier(ligne) {
		var res = '', octets = 0;
		for (var i = 0; i < ligne.length; i++) {
			var c = ligne[i], code = ligne.charCodeAt(i);
			if (code >= 0xD800 && code <= 0xDBFF) { c += ligne[++i]; }
			var n = UTF8.encode(c).length;
			if (octets + n > 75) { res += '\r\n '; octets = 1; }
			res += c;
			octets += n;
		}
		return res + '\r\n';
	}

	// jours : { "jjmmaaaa": texte }, couleurs : { "jjmmaaaa": clé },
	// periodes : [{ c, l, d, f }], titre : nom du calendrier ou ''
	function ecrire(jours, couleurs, periodes, titre) {
		var maintenant = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
		var l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//calendrier.de//Calendrier semestriel//FR', 'CALSCALE:GREGORIAN'];
		if (titre) { l.push('X-WR-CALNAME:' + echapper(titre)); }
		function evenement(uid, d, f, resume, couleur, periode) {
			l.push('BEGIN:VEVENT', 'UID:' + uid + '@calendrier.de', 'DTSTAMP:' + maintenant,
				'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + decaler(f, 1), 'SUMMARY:' + echapper(resume),
				'TRANSP:TRANSPARENT');
			if (couleur) { l.push(X_COULEUR + ':' + couleur); }
			if (periode) { l.push(X_PERIODE + ':TRUE'); }
			l.push('END:VEVENT');
		}
		Object.keys(jours).map(cleJour).sort().forEach(function (k) {
			var id = idJour(k);
			evenement('jour-' + k, k, k, jours[id], couleurs[id], false);
		});
		periodes.forEach(function (p, i) {
			evenement('periode-' + p.d + '-' + p.f + '-' + i, p.d, p.f, p.l, p.c, true);
		});
		l.push('END:VCALENDAR');
		return l.map(plier).join('');
	}

	function estICal(src) { return /^﻿?\s*BEGIN:VCALENDAR/i.test(src); }

	return { lire: lire, ecrire: ecrire, estICal: estICal };
})();
