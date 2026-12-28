// Seite im Dialog „Fernseher koppeln“ des Gerätemanagers. Den Ablauf hält die Instanz (src/admin/fernsehseite.ts); die
// Seite fragt jede Sekunde nach dem Stand. Der Code steht am Fernseher und wird hier eingegeben.
import { $, ablehnungstext, frage, fuelleAuswahl, meldung, nimmTexte, symbol, texte, verbinde } from './seite.js';

const TEXTE = {
    de: {
        anleitung: 'Myzel Home am Fernseher öffnen. Er sucht ioBroker und zeigt dann einen Code.',
        adressen: liste => `Findet er nichts, dort diese Adresse eingeben: ${liste.join(' oder ')}`,
        warten: 'Warte auf den Fernseher',
        zeigtCode: namen => `${namen.map(n => `„${n}“`).join(' und ')} zeigt einen Code`,
        codefeld: 'Code vom Fernseher',
        falsch: 'Der Code passt nicht. Bitte noch einmal vergleichen.',
        voll: 'Zu viele Anfragen. Bitte dieses Fenster schließen und neu öffnen.',
        profil: 'Profil',
        keinProfil: 'Kein Profil',
        ohneProfil: 'Ohne Profil sieht der Fernseher nichts. Ein Profil lässt sich auch später wählen.',
        sicht: (n, m) => `Sieht ${n} ${n === 1 ? 'Karte' : 'Karten'}, ${m} davon bedienbar.`,
        koppeln: 'Koppeln',
        neu: 'Neu beginnen',
        ende: {
            gekoppelt: s => [
                `„${s.name}“ ist gekoppelt`,
                `Am Fernseher jetzt „Weiter“ wählen. ${s.profil ? `Profil: ${s.profil}` : 'Noch ohne Profil'}`,
            ],
            abgelaufen: () => ['Zeit abgelaufen', 'Der Adapter nimmt keine Fernseher mehr an.'],
            getrennt: () => ['Nicht gekoppelt', 'Das hat nicht geklappt. Die Ursache steht im Log.'],
            weg: () => ['Nicht mehr aktiv', 'Bitte dieses Fenster schließen und das Koppeln neu beginnen.'],
        },
    },
    en: {
        anleitung: 'Open Myzel Home on the TV. It searches for ioBroker and then shows a code.',
        adressen: liste => `If it finds nothing, enter this address there: ${liste.join(' or ')}`,
        warten: 'Waiting for the TV',
        zeigtCode: namen => `${namen.map(n => `"${n}"`).join(' and ')} is showing a code`,
        codefeld: 'Code from the TV',
        falsch: 'The code does not match. Please compare it again.',
        voll: 'Too many requests. Please close this window and open it again.',
        profil: 'Profile',
        keinProfil: 'No profile',
        ohneProfil: 'Without a profile the TV sees nothing. A profile can also be chosen later.',
        sicht: (n, m) => `Sees ${n} card${n === 1 ? '' : 's'}, ${m} of them operable.`,
        koppeln: 'Pair',
        neu: 'Start again',
        ende: {
            gekoppelt: s => [
                `"${s.name}" is paired`,
                `Now choose "Continue" on the TV. ${s.profil ? `Profile: ${s.profil}` : 'No profile yet'}`,
            ],
            abgelaufen: () => ['Time is up', 'The adapter no longer accepts TVs.'],
            getrennt: () => ['Not paired', 'That did not work. The cause is in the log.'],
            weg: () => ['No longer active', 'Please close this window and start pairing again.'],
        },
    },
};

const ABFRAGE_MS = 1000;
const vorgang = new URLSearchParams(location.search).get('vorgang');

let t = texte(TEXTE);
let stand;
let profile = '';
let laedt = false;
let bedient = false;

function beschrifte() {
    $('anleitung').textContent = t.anleitung;
    $('codeLabel').textContent = t.codefeld;
    $('profilLabel').textContent = t.profil;
    $('koppeln').textContent = t.koppeln;
    $('neu').textContent = t.neu;
}

function zeigeProfilhinweis() {
    const p = stand.profile.find(x => x.id === $('profil').value);
    $('profilHinweis').textContent = p ? t.sicht(p.karten, p.bedienbar) : t.ohneProfil;
}

function zeigeEingabe() {
    const namen = stand.wartende.map(w => w.name);
    $('adressen').textContent = stand.adressen.length > 0 ? t.adressen(stand.adressen) : '';
    $('warten').textContent = namen.length > 0 ? t.zeigtCode(namen) : t.warten;
    // Nur bei geänderten Profilen, sonst spränge die Auswahl jede Sekunde zurück
    const neu = JSON.stringify([t.koppeln, stand.profile]);
    if (neu !== profile) {
        profile = neu;
        fuelleAuswahl($('profil'), [['', t.keinProfil], ...stand.profile.map(p => [p.id, p.name])], $('profil').value);
        zeigeProfilhinweis();
    }
    if (stand.falsch) {
        $('code').setAttribute('aria-invalid', 'true');
        meldung(t.falsch);
        $('code').select();
    } else if (stand.voll && namen.length === 0) {
        meldung(t.voll);
    }
    const vorher = $('eingabe').hidden;
    $('eingabe').hidden = false;
    $('ende').hidden = true;
    if (vorher) {
        $('code').focus();
    }
}

function zeigeEnde(art) {
    const [titel, text] = t.ende[art](stand);
    $('endeTitel').textContent = titel;
    $('endeText').textContent = text;
    $('endeSymbol').className = `symbol gross ${art === 'gekoppelt' ? 'gut' : 'schlecht'}`;
    $('endeSymbol').replaceChildren(symbol(art === 'gekoppelt' ? 'haken' : 'kreuz'));
    $('neu').hidden = art === 'gekoppelt' || art === 'weg';
    $('eingabe').hidden = true;
    $('ende').hidden = false;
    $('endeTitel').focus();
}

function uebernimm(neu) {
    stand = neu;
    const vorher = t.koppeln;
    t = texte(TEXTE, neu.sprache);
    if (t.koppeln !== vorher) {
        nimmTexte(t);
        beschrifte();
    }
    if (neu.art === 'offen') {
        zeigeEingabe();
    } else {
        meldung('');
        zeigeEnde(neu.art);
    }
}

async function schicke(befehl, nachricht) {
    try {
        const antwort = await frage(befehl, { vorgang, ...nachricht });
        if (antwort.fehler === 'weg') {
            stand = { art: 'weg' };
            meldung('');
            zeigeEnde('weg');
        } else if (antwort.fehler) {
            meldung(ablehnungstext(antwort));
        } else {
            uebernimm(antwort);
        }
    } catch (fehler) {
        meldung(fehler.message);
    }
}

// Eine Abfrage zur Zeit; während jemand koppelt, wäre ihr Stand womöglich älter als die Antwort.
async function lade() {
    if (laedt || bedient || (stand && stand.art !== 'offen')) {
        return;
    }
    laedt = true;
    try {
        await schicke('fernsehstand');
    } finally {
        laedt = false;
    }
}

async function bediene(befehl, nachricht) {
    if (bedient) {
        return;
    }
    bedient = true;
    const knoepfe = ['koppeln', 'neu'].map($);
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
$('profil').addEventListener('change', zeigeProfilhinweis);
$('code').addEventListener('input', () => {
    $('code').removeAttribute('aria-invalid');
    meldung('');
});
$('eingabe').addEventListener('submit', ereignis => {
    ereignis.preventDefault();
    void bediene('fernsehcode', { code: $('code').value, profil: $('profil').value });
});
$('neu').addEventListener('click', () => {
    $('code').value = '';
    void bediene('fernsehNeu');
});
if (verbinde({ name: 'myzel-app.fernseher', lade })) {
    setInterval(() => void lade(), ABFRAGE_MS);
}
