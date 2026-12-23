const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../../public/static/js/calendrier.de/stockage.js'), 'utf8');

function ouvrir(disque, document = { cookie: '' }) {
	const ecritures = [];
	const localStorage = {
		getItem: cle => disque.get(cle) ?? null,
		setItem(cle, valeur) {
			ecritures.push(cle);
			disque.set(cle, valeur);
		},
		removeItem: cle => disque.delete(cle)
	};
	const contexte = vm.createContext({ localStorage, document });
	vm.runInContext(source, contexte);
	const stockage = contexte.Stockage;
	stockage.relire();
	return { stockage, localStorage, ecritures };
}

test('reprend les anciennes données et ne les retire qu’après la première sauvegarde', () => {
	const disque = new Map([
		['jourcouleurs', '{"02012026":"rouge"}'],
		['moislibelles', '{"012026":"Rentrée"}'],
		['jourbandes', '[{"c":"bleu","l":"Congés","d":"20260102","f":"20260105"}]']
	]);
	const document = { cookie: 'jourdetails=' + encodeURIComponent('{"02012026":"Texte historique"}') };
	const { stockage, ecritures } = ouvrir(disque, document);
	assert.equal(stockage.donnees().jourdetails['02012026'], 'Texte historique');
	assert.deepEqual(ecritures, []);

	stockage.modifier(etat => { etat.jourdetails['03012026'] = 'Ajout'; });

	assert.deepEqual(ecritures, ['calendrier']);
	assert.deepEqual([...disque.keys()], ['calendrier']);
	assert.deepEqual(JSON.parse(disque.get('calendrier')), {
		jourdetails: { '02012026': 'Texte historique', '03012026': 'Ajout' },
		jourcouleurs: { '02012026': 'rouge' },
		moislibelles: { '012026': 'Rentrée' },
		jourbandes: [{ c: 'bleu', l: 'Congés', d: '20260102', f: '20260105' }]
	});
	assert.match(document.cookie, /^jourdetails=; expires=/);
});

for (const cle of ['jourdetails', 'calendrier']) {
	test(`préserve les données sous ${cle} si l’écriture du calendrier échoue`, () => {
		const jours = { '02012026': 'Avant' };
		const valeur = cle === 'calendrier' ? { jourdetails: jours } : jours;
		const disque = new Map([[cle, JSON.stringify(valeur)]]);
		const avant = [...disque];
		const { stockage, localStorage } = ouvrir(disque);
		localStorage.setItem = () => { throw new Error('QuotaExceededError'); };

		assert.throws(() => stockage.enregistrer(stockage.vide()), /QuotaExceededError/);
		assert.deepEqual([...disque], avant);
		assert.equal(stockage.lire().jourdetails['02012026'], 'Avant');
	});
}

test('une modification conserve les changements indépendants déjà sauvés par un autre onglet', () => {
	const disque = new Map();
	const premier = ouvrir(disque).stockage;
	const second = ouvrir(disque).stockage;

	premier.modifier(etat => { etat.jourdetails['02012026'] = 'Premier onglet'; });
	second.modifier(etat => { etat.jourcouleurs['02012026'] = 'bleu'; });

	const etat = JSON.parse(disque.get('calendrier'));
	assert.equal(etat.jourdetails['02012026'], 'Premier onglet');
	assert.equal(etat.jourcouleurs['02012026'], 'bleu');
});
