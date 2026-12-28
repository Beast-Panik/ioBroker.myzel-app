// Seite im Dialog „App koppeln“ des Gerätemanagers. Den Ablauf hält die Instanz (src/admin/kopplungsseite.ts); die Seite
// fragt jede Sekunde nach dem Stand und schaltet weiter, sobald sich ein Handy mit dem QR-Code gemeldet hat.
import { $, ablehnungstext, frage, fuelleAuswahl, meldung, nimmTexte, symbol, texte, verbinde } from './seite.js';

const TEXTE = {
    de: {
        scannen: 'Diesen Code mit der App scannen und dort „Koppeln“ tippen.',
        warten: 'Warte auf das Handy',
        gueltig: rest => `Der Code gilt noch ${rest} Minuten und nur einmal. Danach geht es hier von selbst weiter.`,
        qr: 'QR-Code zum Koppeln',
        anfrage: name => `„${name}“ möchte sich verbinden`,
        von: a => `Anfrage von ${a.adresse}, Android ${a.android}, App ${a.appVersion}`,
        profil: 'Profil',
        keinProfil: 'Kein Profil',
        ohneProfil: 'Ohne Profil sieht die App nichts. Ein Profil lässt sich auch später wählen.',
        sicht: (n, m) => `Sieht ${n} ${n === 1 ? 'Karte' : 'Karten'}, ${m} davon bedienbar.`,
        ablehnen: 'Ablehnen',
        koppeln: 'Koppeln',
        neu: 'Neuer QR-Code',
        ende: {
            gekoppelt: s => [`„${s.name}“ ist gekoppelt`, s.profil ? `Profil: ${s.profil}` : 'Noch ohne Profil'],
            abgelehnt: () => ['Abgelehnt', 'Das Handy ist nicht gekoppelt.'],
            abgelaufen: () => ['Zeit abgelaufen', 'Der QR-Code gilt nicht mehr.'],
            getrennt: () => ['Handy getrennt', 'Die App hat die Verbindung vor dem Koppeln getrennt.'],
            keineAdresse: () => [
                'Keine Adresse bekannt',
                'Bitte in den Einstellungen der Instanz eine Adresse des Adapters eintragen.',
            ],
            weg: () => ['Nicht mehr aktiv', 'Bitte dieses Fenster schließen und das Koppeln neu beginnen.'],
        },
    },
    en: {
        scannen: 'Scan this code with the app and tap “Pair” there.',
        warten: 'Waiting for the phone',
        gueltig: rest =>
            `The code is valid for another ${rest} minutes and once only. Then it continues here by itself.`,
        qr: 'QR code for pairing',
        anfrage: name => `"${name}" wants to connect`,
        von: a => `Request from ${a.adresse}, Android ${a.android}, app ${a.appVersion}`,
        profil: 'Profile',
        keinProfil: 'No profile',
        ohneProfil: 'Without a profile the app sees nothing. A profile can also be chosen later.',
        sicht: (n, m) => `Sees ${n} card${n === 1 ? '' : 's'}, ${m} of them operable.`,
        ablehnen: 'Decline',
        koppeln: 'Pair',
        neu: 'New QR code',
        ende: {
            gekoppelt: s => [`"${s.name}" is paired`, s.profil ? `Profile: ${s.profil}` : 'No profile yet'],
            abgelehnt: () => ['Declined', 'The phone is not paired.'],
            abgelaufen: () => ['Time is up', 'The QR code is no longer valid.'],
            getrennt: () => ['Phone disconnected', 'The app disconnected before pairing.'],
            keineAdresse: () => [
                'No address known',
                'Please enter an address of the adapter in the settings of the instance.',
            ],
            weg: () => ['No longer active', 'Please close this window and start pairing again.'],
        },
    },
};

const ABFRAGE_MS = 1000;
// Heller Rand um den Code, wie ihn die Norm verlangt
const RAND = 4;

const vorgang = new URLSearchParams(location.search).get('vorgang');

let t = texte(TEXTE);
let stand;
// Uhr der Instanz minus Uhr des Browsers, für die Restzeit
let versatz = 0;
let gezeigterCode;
let gezeigteAnfrage;
let laedt = false;
let bedient = false;

function beschrifte() {
    $('scannen').textContent = t.scannen;
    $('warten').textContent = t.warten;
    $('qr').setAttribute('aria-label', t.qr);
    $('profilLabel').textContent = t.profil;
    $('ablehnen').textContent = t.ablehnen;
    $('annehmen').textContent = t.koppeln;
    $('neu').textContent = t.neu;
}

function zeigeSchritt(id, fokus) {
    if (!$(id).hidden) {
        return;
    }
    for (const schritt of ['code', 'anfrage', 'ende']) {
        $(schritt).hidden = schritt !== id;
    }
    // Damit auch ein Vorleseprogramm merkt, dass es weitergeht
    if (fokus) {
        $(fokus).focus();
    }
}

function zeigeRest() {
    if (stand?.art !== 'code') {
        return;
    }
    const s = Math.max(0, Math.ceil((stand.gueltigBis - Date.now() - versatz) / 1000));
    $('gueltig').textContent = t.gueltig(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
}

function zeigeProfilhinweis() {
    const p = stand.profile.find(x => x.id === $('profil').value);
    $('profilHinweis').textContent = p ? t.sicht(p.karten, p.bedienbar) : t.ohneProfil;
}

function zeigeAnfrage() {
    // Nur einmal je Anfrage, sonst sprängen Auswahl und Fokus jede Sekunde zurück.
    if (gezeigteAnfrage !== stand.nummer) {
        gezeigteAnfrage = stand.nummer;
        $('anfrageTitel').textContent = t.anfrage(stand.name);
        $('anfrageVon').textContent = t.von(stand);
        fuelleAuswahl($('profil'), [['', t.keinProfil], ...stand.profile.map(p => [p.id, p.name])], '');
        zeigeProfilhinweis();
    }
    zeigeSchritt('anfrage', 'anfrageTitel');
}

function zeigeEnde(art) {
    const [titel, text] = t.ende[art](stand);
    $('endeTitel').textContent = titel;
    $('endeText').textContent = text;
    $('endeSymbol').className = `symbol gross ${art === 'gekoppelt' ? 'gut' : 'schlecht'}`;
    $('endeSymbol').replaceChildren(symbol(art === 'gekoppelt' ? 'haken' : 'kreuz'));
    $('neu').hidden = art === 'gekoppelt' || art === 'weg';
    zeigeSchritt('ende', 'endeTitel');
}

function uebernimm(neu) {
    stand = neu;
    versatz = neu.jetzt - Date.now();
    const vorher = t.code;
    t = texte(TEXTE, neu.sprache);
    if (t.code !== vorher) {
        nimmTexte(t);
        beschrifte();
    }
    if (neu.art === 'code') {
        if (neu.qr) {
            const seite = neu.qr.groesse + 2 * RAND;
            $('qr').setAttribute('viewBox', `${-RAND} ${-RAND} ${seite} ${seite}`);
            $('qrPfad').setAttribute('d', neu.qr.pfad);
            gezeigterCode = neu.nummer;
        }
        zeigeRest();
        zeigeSchritt('code');
    } else if (neu.art === 'anfrage') {
        zeigeAnfrage();
    } else {
        zeigeEnde(neu.art);
    }
}

async function schicke(befehl, nachricht) {
    try {
        const antwort = await frage(befehl, { vorgang, code: gezeigterCode, ...nachricht });
        if (antwort.fehler === 'weg') {
            stand = { art: 'weg' };
            zeigeEnde('weg');
        } else if (antwort.fehler) {
            meldung(ablehnungstext(antwort));
            return;
        } else {
            uebernimm(antwort);
        }
        meldung('');
    } catch (fehler) {
        meldung(fehler.message);
    }
}

// Eine Abfrage zur Zeit; während jemand entscheidet, wäre ihr Stand womöglich älter als die Antwort.
async function lade() {
    if (laedt || bedient || (stand && stand.art !== 'code' && stand.art !== 'anfrage')) {
        return;
    }
    laedt = true;
    try {
        await schicke('kopplungsstand');
    } finally {
        laedt = false;
    }
}

async function bediene(befehl, nachricht) {
    if (bedient) {
        return;
    }
    bedient = true;
    const knoepfe = ['annehmen', 'ablehnen', 'neu'].map($);
    knoepfe.forEach(k => (k.disabled = true));
    try {
        await schicke(befehl, nachricht);
    } finally {
        bedient = false;
        knoepfe.forEach(k => (k.disabled = false));
    }
}

nimmTexte(t);
beschrifte();
$('handy').append(symbol('handy'));
$('profil').addEventListener('change', zeigeProfilhinweis);
$('anfrage').addEventListener('submit', ereignis => {
    ereignis.preventDefault();
    void bediene('kopplungsantwort', { nummer: stand.nummer, ja: true, profil: $('profil').value });
});
$('ablehnen').addEventListener('click', () => void bediene('kopplungsantwort', { nummer: stand.nummer, ja: false }));
$('neu').addEventListener('click', () => void bediene('kopplungNeu'));
if (verbinde({ name: 'myzel-app.koppeln', lade })) {
    setInterval(() => {
        zeigeRest();
        void lade();
    }, ABFRAGE_MS);
}
