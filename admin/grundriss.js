// Seite im Reiter „Grundriss“ der Instanzeinstellungen: Plan der Wohnung hochladen, Räume und Melder zuordnen. Prüfen
// und speichern tut die Instanz; jede Wahl gilt sofort.
import {
    $,
    ablehnungstext,
    frage,
    fuelleAuswahl,
    knoten,
    ladeStand,
    meldung,
    nimmTexte,
    texte,
    verbinde,
} from './seite.js';

const TEXTE = {
    de: {
        hinweis:
            'Der Plan der Wohnung für die Apps: Übersicht mit den Werten je Raum und bei einem Alarm der Ort der ' +
            'Bewegung. Er bleibt auf diesem ioBroker und geht nur an die Apps der gewählten Profile. Änderungen gelten sofort.',
        waehlen: 'Plan hochladen',
        ersetzen: 'Neue Fassung hochladen',
        plan: 'Grundriss',
        drehen: 'Plan drehen',
        drehenHinweis:
            'Dreht um 90° nach rechts. Handys legen den Plan zusätzlich so, dass er möglichst groß ist: Steht er dort ' +
            'auf dem Kopf, zweimal drehen.',
        raeume: 'Räume',
        raeumeHinweis: 'Welcher Raum in ioBroker zu welchem Raum im Plan gehört. Gleiche Namen sind schon zugeordnet.',
        keiner: 'Keiner',
        stellen: 'Melder für den Alarm',
        stellenHinweis: 'Wo die Melder aus dem Reiter „Alarm“ im Plan liegen.',
        nirgends: 'Nicht im Plan',
        raum: name => `Raum: ${name}`,
        tuer: (a, b) => `Tür: ${a} – ${b}`,
        draussen: 'draußen',
        profile: 'Profile, deren Apps den Plan sehen',
        entfernen: 'Grundriss löschen',
        frage: 'Den Grundriss wirklich löschen? Die Zuordnung geht mit verloren.',
        laedt: 'Lädt …',
        keinJson: 'Die Datei ist kein gültiges JSON.',
        zuGross: 'Die Datei ist zu groß für einen Grundriss.',
        ablehnung: {
            weg: 'Den Grundriss gibt es nicht mehr. Bitte neu hochladen.',
            ungueltig: 'Die Datei ist kein brauchbarer Grundriss:',
        },
    },
    en: {
        hinweis:
            'The plan of the home for the apps: an overview with the values of each room and, during an alarm, where ' +
            'the motion is. It stays on this ioBroker and only goes to apps of the chosen profiles. Changes apply at once.',
        waehlen: 'Upload plan',
        ersetzen: 'Upload new version',
        plan: 'Floor plan',
        drehen: 'Rotate plan',
        drehenHinweis:
            'Turns it 90° to the right. Phones also lay the plan so that it is as large as possible: if it is upside ' +
            'down there, rotate twice.',
        raeume: 'Rooms',
        raeumeHinweis: 'Which room in ioBroker belongs to which room in the plan. Equal names are already matched.',
        keiner: 'None',
        stellen: 'Sensors for the alarm',
        stellenHinweis: 'Where the sensors of the tab “Alarm” are in the plan.',
        nirgends: 'Not in the plan',
        raum: name => `Room: ${name}`,
        tuer: (a, b) => `Door: ${a} – ${b}`,
        draussen: 'outside',
        profile: 'Profiles whose apps see the plan',
        entfernen: 'Delete floor plan',
        frage: 'Really delete the floor plan? The assignment is lost as well.',
        laedt: 'Loading …',
        keinJson: 'The file is not valid JSON.',
        zuGross: 'The file is too large for a floor plan.',
        ablehnung: {
            weg: 'The floor plan no longer exists. Please upload it again.',
            ungueltig: 'The file is not a usable floor plan:',
        },
    },
};

const DATEI_BIS = 1024 * 1024;
const SVG = 'http://www.w3.org/2000/svg';
let t = texte(TEXTE);

function form(name, klasse, werte) {
    const f = document.createElementNS(SVG, name);
    f.setAttribute('class', klasse);
    for (const [k, v] of Object.entries(werte)) {
        f.setAttribute(k, v);
    }
    return f;
}

function zeichne(plan) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', `0 0 ${plan.breite} ${plan.hoehe}`);
    const rechteck = (klasse, [x, y, width, height]) => svg.append(form('rect', klasse, { x, y, width, height }));
    for (const r of plan.raeume) {
        svg.append(form('polygon', 'planraum', { points: r.umriss.map(p => p.join(',')).join(' ') }));
    }
    plan.waende.forEach(w => rechteck('wand', w));
    plan.tueren.forEach(d => rechteck('tuer', d.oeffnung));
    plan.fenster.forEach(f => rechteck('fenster', f));
    for (const r of plan.raeume) {
        const schrift = form('text', 'planname', { x: r.ort[0], y: r.ort[1] });
        schrift.textContent = r.name;
        svg.append(schrift);
    }
    $('plan').replaceChildren(svg);
}

function auswahl(name, optionen, wert, waehle) {
    const feld = knoten('label', 'feld');
    const select = knoten('select');
    fuelleAuswahl(select, optionen, wert);
    select.addEventListener('change', () => void waehle(select.value));
    feld.append(knoten('span', '', name), select);
    return feld;
}

function zeige(stand) {
    t = texte(TEXTE, stand.sprache);
    nimmTexte(t);
    beschrifte();
    frageLoeschen(false);
    $('waehlen').disabled = false;
    $('waehlen').textContent = stand.plan ? t.ersetzen : t.waehlen;
    $('inhalt').hidden = !stand.plan;
    if (!stand.plan) {
        return;
    }
    const { plan } = stand;
    zeichne(plan);
    const raeume = [['', t.keiner], ...stand.raeume.map(r => [r.id, r.name])];
    $('raeume').replaceChildren(
        ...plan.raeume.map(r =>
            auswahl(r.name, raeume, stand.zuordnung[r.id] ?? '', v => stelle({ raeume: { [r.id]: v } })),
        ),
    );
    const namen = new Map(plan.raeume.map(r => [r.id, r.name]));
    const plaetze = [
        ['', t.nirgends],
        ...plan.raeume.map(r => [`raum:${r.id}`, t.raum(r.name)]),
        ...plan.tueren.map(d => [`tuer:${d.id}`, t.tuer(...d.raeume.map(id => namen.get(id) ?? t.draussen))]),
    ];
    $('stellenTeil').hidden = stand.stellen.length === 0;
    $('stellen').replaceChildren(
        ...stand.stellen.map(s => auswahl(s.name, plaetze, s.platz, v => stelle({ stellen: { [s.name]: v } }))),
    );
    $('profile').replaceChildren(
        ...stand.profile.map(p => {
            const zeile = knoten('label', 'profilzeile');
            const haken = knoten('input');
            haken.type = 'checkbox';
            haken.value = p.id;
            haken.checked = p.sieht;
            haken.addEventListener('change', () => {
                const gewaehlt = [...$('profile').querySelectorAll('input:checked')].map(h => h.value);
                void stelle({ profile: gewaehlt });
            });
            zeile.append(haken, knoten('span', '', p.name));
            return zeile;
        }),
    );
}

const lade = () => ladeStand('grundrissstand', zeige);

async function sende(befehl, nachricht) {
    try {
        const antwort = await frage(befehl, nachricht);
        if (!antwort.fehler) {
            meldung('');
            zeige(antwort.stand);
            return;
        }
        // Erst neu laden, sonst nähme das Laden die Meldung wieder weg
        await lade();
        meldung(ablehnungstext(antwort));
    } catch (fehler) {
        meldung(fehler.message);
    }
}

const stelle = nachricht => sende('stelleGrundriss', nachricht);

async function nimmDatei() {
    const datei = $('datei').files[0];
    // Damit dieselbe Datei noch einmal gewählt werden kann
    const text = datei && datei.size <= DATEI_BIS ? await datei.text() : undefined;
    $('datei').value = '';
    if (!datei) {
        return;
    }
    if (text === undefined) {
        meldung(t.zuGross);
        return;
    }
    let inhalt;
    try {
        inhalt = JSON.parse(text);
    } catch {
        meldung(t.keinJson);
        return;
    }
    await sende('ladeGrundriss', { datei: inhalt });
}

function frageLoeschen(ja) {
    $('entfernen').hidden = ja;
    for (const id of ['frageText', 'nicht', 'wirklich']) {
        $(id).hidden = !ja;
    }
}

function beschrifte() {
    $('hinweis').textContent = t.hinweis;
    $('plan').setAttribute('aria-label', t.plan);
    $('drehen').textContent = t.drehen;
    $('drehenHinweis').textContent = t.drehenHinweis;
    $('raeumeTitel').textContent = t.raeume;
    $('raeumeHinweis').textContent = t.raeumeHinweis;
    $('stellenTitel').textContent = t.stellen;
    $('stellenHinweis').textContent = t.stellenHinweis;
    $('profileTitel').textContent = t.profile;
    $('entfernen').textContent = t.entfernen;
    $('frageText').textContent = t.frage;
    $('nicht').textContent = t.abbrechen;
    $('wirklich').textContent = t.loeschen;
}

beschrifte();
$('waehlen').textContent = t.waehlen;
meldung(t.laedt);
$('waehlen').addEventListener('click', () => $('datei').click());
$('datei').addEventListener('change', () => void nimmDatei());
$('drehen').addEventListener('click', () => void sende('dreheGrundriss'));
$('entfernen').addEventListener('click', () => frageLoeschen(true));
$('nicht').addEventListener('click', () => frageLoeschen(false));
$('wirklich').addEventListener('click', () => void sende('loescheGrundriss'));
verbinde({ name: 'myzel-app-grundriss', lade });
