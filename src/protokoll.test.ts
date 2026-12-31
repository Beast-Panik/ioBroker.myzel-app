import { BEISPIELPLAN } from '../test/beispielplan';
import { type Plan, planAusDatei } from './app/grundriss';
import Ajv2020 from 'ajv/dist/2020';
import { expect } from 'chai';
import adapterAnApp from '../protokoll/v1/adapter-an-app.schema.json';
import appAnAdapter from '../protokoll/v1/app-an-adapter.schema.json';
import gemeinsam from '../protokoll/v1/gemeinsam.schema.json';

const ajv = new Ajv2020({ strict: true });
ajv.addSchema(gemeinsam);
const anAdapter = ajv.compile(appAnAdapter);
const anApp = ajv.compile(adapterAnApp);

const zeit = 1793720000000;
const zugang = 'A'.repeat(43);
const geraet = { android: '15', appVersion: '1.0.0' };

const gueltigAnAdapter: Record<string, unknown>[] = [
    { t: 'hallo', v: 3, app: 'abcdefgh', zugang, geraet },
    { t: 'hallo', v: 4, app: 'abcdefgh', zugang, geraet },
    { t: 'koppeln', v: 3, geheimnis: 'b'.repeat(22), name: 'Tablet Flur', geraet },
    { t: 'abo', ids: ['zigbee.0.lampe.state', 'hm-rpc.0.ABC:1.LEVEL', 'javascript.0.Küche.Temperatur'] },
    { t: 'setze', n: 7, id: 'zigbee.0.lampe.state', val: true },
    { t: 'bild', n: 3, karte: 'k1_a' },
    { t: 'akku', stand: 87, laedt: false, zeit },
    { t: 'anruf', status: 'klingelt', richtung: 'eingehend', nummer: '+4930123456', name: 'Mama', zeit },
    { t: 'anruf', status: 'frei', zeit },
    {
        t: 'benachrichtigung',
        app: 'Signal',
        paket: 'org.thoughtcrime.securesms',
        titel: 'Anna',
        text: 'Bin gleich da',
        zeit,
    },
    { t: 'auswahl', apps: [{ paket: 'org.thoughtcrime.securesms', app: 'Signal' }] },
    { t: 'auswahl', apps: [] },
    { t: 'hallo', v: 7, app: 'abcdefgh', zugang, geraet },
    { t: 'zone', id: 'zuhause', drin: true, zeit },
    { t: 'zone', id: 'z', drin: false, zeit },
    { t: 'zonenstand', aktiv: true, drin: ['zuhause', 'arbeit_2'], zeit },
    { t: 'zonenstand', aktiv: false, grund: 'hintergrund', drin: [], zeit },
    { t: 'standort', breite: 50.941303, laenge: -6.958304, genauigkeit: 12.5, zeit },
    { t: 'standort', breite: -90, laenge: 180, genauigkeit: 0, zeit },
    { t: 'zonenstand', aktiv: false, grund: 'aus', drin: [], zeit },
    { t: 'vorschlag', breite: 50.941303, laenge: 6.958304, genauigkeit: 12, zeit },
    { t: 'angezeigt', id: 'Ab3_-xY9' },
    { t: 'entwarnung', seit: zeit },
    { t: 'scharf', an: true },
    { t: 'anfrage', v: 12, art: 'fernseher', zusage: zugang, name: 'Fernseher', geraet },
    { t: 'aufdecken', n: 'b'.repeat(22) },
];

const ungueltigAnAdapter: [string, Record<string, unknown>][] = [
    ['unbekanntes Feld', { t: 'hallo', v: 3, app: 'abcdefgh', zugang, geraet, extra: 1 }],
    ['Version 2', { t: 'hallo', v: 2, app: 'abcdefgh', zugang, geraet }],
    ['laufende Nummer 0', { t: 'setze', n: 0, id: 'a.b', val: 1 }],
    ['verbotenes Zeichen in ID', { t: 'setze', n: 1, id: 'a.b*', val: 1 }],
    ['Objekt als Wert', { t: 'setze', n: 1, id: 'a.b', val: { x: 1 } }],
    ['Akku 101', { t: 'akku', stand: 101, laedt: false, zeit }],
    ['Leerzeichen in Rufnummer', { t: 'anruf', status: 'klingelt', nummer: '030 123', zeit }],
    ['Schrägstrich im Paketnamen', { t: 'benachrichtigung', app: 'X', paket: '../etc', zeit }],
    ['Anfrage ohne Zusage', { t: 'anfrage', v: 12, art: 'fernseher', name: 'X', geraet }],
    ['Anfrage anderer Art', { t: 'anfrage', v: 12, art: 'handy', zusage: zugang, name: 'X', geraet }],
    ['Zufallszahl zu kurz', { t: 'aufdecken', n: 'b'.repeat(21) }],
    ['Entwarnung ohne Zeit', { t: 'entwarnung' }],
    ['Scharf ohne Richtung', { t: 'scharf' }],
    ['Bild ohne Karte', { t: 'bild', n: 3 }],
    ['Version 16', { t: 'hallo', v: 16, app: 'abcdefgh', zugang, geraet }],
    ['Zone mit belegter ID letzte', { t: 'zone', id: 'letzte', drin: true, zeit }],
    ['Zone mit Großbuchstaben', { t: 'zone', id: 'Zuhause', drin: true, zeit }],
    ['Zone mit Ziffer vorn', { t: 'zone', id: '1a', drin: true, zeit }],
    ['Zone mit 31 Zeichen', { t: 'zone', id: 'a'.repeat(31), drin: true, zeit }],
    ['Zone ohne drin', { t: 'zone', id: 'zuhause', zeit }],
    ['Zone mit Koordinaten', { t: 'zone', id: 'zuhause', drin: true, zeit, breite: 50 }],
    ['Zonenstand mit unbekanntem Grund', { t: 'zonenstand', aktiv: false, grund: 'akku', drin: [], zeit }],
    ['Zonenstand mit doppelter Zone', { t: 'zonenstand', aktiv: true, drin: ['a', 'a'], zeit }],
    ['Zonenstand ohne drin', { t: 'zonenstand', aktiv: true, zeit }],
    ['Standort Breite 91', { t: 'standort', breite: 91, laenge: 0, genauigkeit: 5, zeit }],
    ['Standort Länge -181', { t: 'standort', breite: 0, laenge: -181, genauigkeit: 5, zeit }],
    ['Standort Genauigkeit negativ', { t: 'standort', breite: 0, laenge: 0, genauigkeit: -1, zeit }],
    ['Standort ohne Zeit', { t: 'standort', breite: 0, laenge: 0, genauigkeit: 5 }],
    ['Standort als Text', { t: 'standort', breite: '50.9', laenge: 0, genauigkeit: 5, zeit }],
    ['Vorschlag Breite 91', { t: 'vorschlag', breite: 91, laenge: 0, genauigkeit: 5, zeit }],
    ['Vorschlag ohne Genauigkeit', { t: 'vorschlag', breite: 0, laenge: 0, zeit }],
    ['Vorschlag mit Namen', { t: 'vorschlag', breite: 0, laenge: 0, genauigkeit: 5, zeit, name: 'Zuhause' }],
    ['Auswahl mit Schrägstrich im Paketnamen', { t: 'auswahl', apps: [{ paket: '../etc', app: 'X' }] }],
    ['Auswahl ohne Namen', { t: 'auswahl', apps: [{ paket: 'org.signal' }] }],
    ['Auswahl mit leerem Namen', { t: 'auswahl', apps: [{ paket: 'org.signal', app: '' }] }],
    [
        'Auswahl mit 101 Apps',
        { t: 'auswahl', apps: Array.from({ length: 101 }, (_, i) => ({ paket: `a.b${i}`, app: 'X' })) },
    ],
    ['Nachricht der Gegenrichtung', { t: 'gekoppelt', app: 'abcdefgh', zugang }],
];

const handydaten = { akku: true, anruf: false, benachrichtigung: true };
const an = { id: 'zigbee.0.lampe.state', typ: 'boolean', recht: 'schreiben' };
const hell = {
    id: 'zigbee.0.lampe.hell',
    typ: 'number',
    einheit: '%',
    min: 0,
    max: 100,
    schritt: 1,
    recht: 'schreiben',
};
const soll = { id: 'heizung.0.soll', typ: 'number', einheit: '°C', min: 5, max: 30, schritt: 0.5, recht: 'schreiben' };
const temp = { id: 'zigbee.0.sensor.temp', typ: 'number', einheit: '°C', recht: 'lesen', name: 'Temperatur' };
const ohne = (o: Record<string, unknown>, feld: string): Record<string, unknown> =>
    Object.fromEntries(Object.entries(o).filter(([k]) => k !== feld));
const karte = (typ: string, teile: Record<string, unknown>): Record<string, unknown> => ({
    id: 'k',
    name: 'Karte',
    typ,
    raum: 'enum.rooms.living_room',
    teile,
});
const rechte = (karten: unknown[]): Record<string, unknown> => ({
    t: 'rechte',
    profil: 'Gast',
    raeume: [],
    karten,
    handydaten,
});

const plan = planAusDatei(BEISPIELPLAN) as Plan;

const gueltigAnApp: Record<string, unknown>[] = [
    { t: 'grundriss' },
    { t: 'grundriss', plan },
    {
        t: 'alarm',
        seit: zeit,
        stellen: [{ name: 'Flur', art: 'bewegung', jetzt: true, zeit, raum: 'flur' }],
        verlauf: [{ nr: 1, name: 'Flur', art: 'bewegung', von: zeit }],
    },
    {
        t: 'willkommen',
        v: 3,
        adapter: 'a'.repeat(26),
        adressen: ['192.168.1.5:8095', '[fd00::5]:8095'],
        handydaten,
        profil: 'Familie',
        raeume: [{ id: 'enum.rooms.living_room', name: 'Wohnzimmer' }],
        karten: [
            karte('lampe', {
                schalten: an,
                helligkeit: hell,
                farbe: { id: 'z.0.l.farbe', typ: 'string', recht: 'lesen' },
                farbtemperatur: { id: 'z.0.l.ct', typ: 'number', min: 153, max: 500, recht: 'schreiben' },
            }),
            { id: 'steckdose', name: 'Steckdose', typ: 'schalter', teile: { schalten: { ...an, recht: 'lesen' } } },
            karte('messwert', {
                wert1: temp,
                wert2: {
                    id: 'z.0.fenster',
                    typ: 'boolean',
                    recht: 'lesen',
                    name: 'Fenster',
                    auswahl: { true: 'offen' },
                },
                wert4: { id: 'z.0.text', typ: 'string', recht: 'lesen', name: '' },
            }),
            karte('thermostat', { soll, ist: ohne(temp, 'name') }),
        ],
    },
    { t: 'kopplung', adapter: 'a'.repeat(26), n: 'b'.repeat(22) },
    rechte([]),
    {
        ...rechte([]),
        raeume: [
            { id: 'enum.rooms.bad', name: 'Bad', etage: 'og' },
            { id: 'enum.rooms.flur', name: 'Flur' },
        ],
        etagen: [{ id: 'og', name: 'Obergeschoss', kurz: 'OG' }],
    },
    { ...rechte([]), etagen: [] },
    { ...rechte([]), wetter: { himmel: 'schneeregen', tag: false } },
    {
        ...rechte([]),
        handydaten: { ...handydaten, zonen: true, standort: false },
        zonen: [
            { id: 'arbeit', name: 'Arbeit', breite: 50.9375, laenge: 6.9603, radius: 100 },
            { id: 'zuhause', name: 'Zuhause', breite: -33.8688, laenge: 151.2093, radius: 10000 },
        ],
    },
    { ...rechte([]), handydaten: { ...handydaten, zonen: false, standort: true }, zonen: [] },
    { t: 'fehler', code: 'version', unterstuetzt: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] },
    { t: 'werte', werte: { 'zigbee.0.lampe.state': { val: true, ack: true, ts: zeit }, 'x.0.leer': null } },
    { t: 'alarm' },
    {
        t: 'alarm',
        seit: zeit,
        stellen: [
            { name: 'Flur', art: 'bewegung', jetzt: true, zeit },
            { name: 'Tür', art: 'offen', jetzt: false },
        ],
    },
    { t: 'bild', n: 3, daten: '/9j/4AA=' },
    { t: 'bild', n: 3 },
    rechte([karte('medien', { status: { id: 'e.0.s', typ: 'string', recht: 'lesen' }, vor: an, spulen: hell })]),
    { t: 'quittung', n: 7, ok: false, fehler: 'rechte' },
    { t: 'hinweis', id: 'Ab3_-xY9', titel: 'Waschmaschine', text: 'Fertig', wichtigkeit: 'normal', zeit },
    { t: 'fehler', code: 'version', unterstuetzt: [3, 4] },
];

const ungueltigAnApp: [string, Record<string, unknown>][] = [
    ['unbekanntes Feld bei zusammengesetzter Nachricht', { ...rechte([]), extra: true }],
    ['rechte ohne Handydaten', { t: 'rechte', profil: 'Gast', raeume: [], karten: [] }],
    ['einzelne Datenpunkte', { ...rechte([]), datenpunkte: [] }],
    ['Wetter mit Ort', { ...rechte([]), wetter: { himmel: 'klar', tag: true, ort: 'X' } }],
    ['Wetter unbekannt', { ...rechte([]), wetter: { himmel: 'unbekannt', tag: true } }],
    ['Etage ohne Kurzname', { ...rechte([]), etagen: [{ id: 'og', name: 'Obergeschoss' }] }],
    ['Kurzname zu lang', { ...rechte([]), etagen: [{ id: 'og', name: 'Obergeschoss', kurz: 'OBERGESCH' }] }],
    ['Etage mit leerem Namen', { ...rechte([]), etagen: [{ id: 'og', name: '', kurz: 'OG' }] }],
    ['Etage mit fremdem Feld', { ...rechte([]), etagen: [{ id: 'og', name: 'O', kurz: 'OG', farbe: 1 }] }],
    ['Etage eines Raums keine Kennung', { ...rechte([]), raeume: [{ id: 'enum.rooms.a', name: 'A', etage: 'O G' }] }],
    [
        'keine Adresse',
        {
            t: 'willkommen',
            v: 3,
            adapter: 'a'.repeat(26),
            adressen: [],
            handydaten,
            profil: 'x',
            raeume: [],
            karten: [],
        },
    ],
    ['unbekannter Fehlercode', { t: 'fehler', code: 'unbekannt' }],
    ['Zone mit Radius 99', { ...rechte([]), zonen: [{ id: 'a', name: 'A', breite: 0, laenge: 0, radius: 99 }] }],
    [
        'Zone mit Radius als Bruch',
        { ...rechte([]), zonen: [{ id: 'a', name: 'A', breite: 0, laenge: 0, radius: 150.5 }] },
    ],
    ['Zone ohne Namen', { ...rechte([]), zonen: [{ id: 'a', name: '', breite: 0, laenge: 0, radius: 300 }] }],
    [
        'Zone mit fremdem Feld',
        { ...rechte([]), zonen: [{ id: 'a', name: 'A', breite: 0, laenge: 0, radius: 300, x: 1 }] },
    ],
    ['Zone mit belegter ID', { ...rechte([]), zonen: [{ id: 'aktiv', name: 'A', breite: 0, laenge: 0, radius: 300 }] }],
    [
        '21 Zonen',
        {
            ...rechte([]),
            zonen: Array.from({ length: 21 }, (_, i) => ({
                id: `z${i}`,
                name: 'Z',
                breite: 0,
                laenge: 0,
                radius: 300,
            })),
        },
    ],
    ['Handydaten mit unbekannter Art', { ...rechte([]), handydaten: { ...handydaten, kamera: true } }],
    ['unbekannter Kartentyp', rechte([karte('rollladen', { schalten: an })])],
    ['Karte ohne Teil', rechte([karte('lampe', {})])],
    ['Teil eines anderen Typs', rechte([karte('lampe', { soll })])],
    ['Schalter ohne schalten', rechte([karte('schalter', {})])],
    ['Thermostat ohne Soll', rechte([karte('thermostat', { ist: { ...soll, recht: 'lesen' } })])],
    ['Schalter als Zahl', rechte([karte('schalter', { schalten: { ...an, typ: 'number' } })])],
    ['Helligkeit ohne Bereich', rechte([karte('lampe', { helligkeit: { ...an, typ: 'number' } })])],
    ['Solltemperatur ohne Schritt', rechte([karte('thermostat', { soll: ohne(soll, 'schritt') })])],
    ['Schritt 0', rechte([karte('lampe', { helligkeit: { ...hell, schritt: 0 } })])],
    ['Isttemperatur bedienbar', rechte([karte('thermostat', { soll, ist: { ...soll } })])],
    ['Messwert ohne Bezeichnung', rechte([karte('messwert', { wert1: ohne(temp, 'name') })])],
    ['Messwert bedienbar', rechte([karte('messwert', { wert1: { ...temp, recht: 'schreiben' } })])],
    ['Bezeichnung außerhalb des Messwerts', rechte([karte('schalter', { schalten: { ...an, name: 'An' } })])],
    ['Messwert mit unbekannter Art', rechte([karte('messwert', { wert1: { ...temp, art: 'geruch' } })])],
    ['erreichbar mit Zahl', rechte([{ ...karte('messwert', { wert1: temp }), erreichbar: { id: 'a.b', gut: 1 } }])],
    ['geradeAn als Text', rechte([{ ...karte('schalter', { schalten: an }), geradeAn: 'nein' }])],
    ['Medien ohne Status', rechte([karte('medien', { vor: an })])],
    ['Titel bedienbar', rechte([karte('medien', { status: an, titel: an })])],
    ['Verlauf ohne Alarm', { t: 'alarm', verlauf: [] }],
    ['Verlauf ohne Nummer', { t: 'alarm', seit: zeit, stellen: [], verlauf: [{ name: 'X', art: 'offen', von: zeit }] }],
    ['Grundriss ohne Räume', { t: 'grundriss', plan: { ...plan, raeume: [] } }],
    ['Grundriss mit fremdem Feld', { t: 'grundriss', plan: { ...plan, adresse: 'X' } }],
    ['Grundriss mit halbem Punkt', { t: 'grundriss', plan: { ...plan, aussen: [[0], [1, 0], [1, 1]] } }],
    ['Alarm ohne Stellen', { t: 'alarm', seit: zeit }],
    ['Alarm mit unbekannter Art', { t: 'alarm', seit: zeit, stellen: [{ name: 'X', art: 'rauch', jetzt: true }] }],
    ['Bild nicht base64', { t: 'bild', n: 3, daten: 'http://a' }],
    ['Messwert mit wert5', rechte([karte('messwert', { wert5: temp })])],
    ['Kartenkennung mit Großbuchstaben', rechte([{ ...karte('schalter', { schalten: an }), id: 'Lampe' }])],
    ['Raum mit verbotenem Zeichen', rechte([{ ...karte('schalter', { schalten: an }), raum: 'enum.rooms.a*' }])],
];

describe('Protokoll 3, Schemata', () => {
    describe('App an Adapter', () => {
        for (const nachricht of gueltigAnAdapter) {
            it(`nimmt an: ${String(nachricht.t)}`, () => {
                expect(anAdapter(nachricht), JSON.stringify(anAdapter.errors?.[0])).to.be.true;
            });
        }
        for (const [fall, nachricht] of ungueltigAnAdapter) {
            it(`lehnt ab: ${fall}`, () => {
                expect(anAdapter(nachricht)).to.be.false;
            });
        }
    });

    describe('Adapter an App', () => {
        for (const nachricht of gueltigAnApp) {
            it(`nimmt an: ${String(nachricht.t)}`, () => {
                expect(anApp(nachricht), JSON.stringify(anApp.errors?.[0])).to.be.true;
            });
        }
        for (const [fall, nachricht] of ungueltigAnApp) {
            it(`lehnt ab: ${fall}`, () => {
                expect(anApp(nachricht)).to.be.false;
            });
        }
    });
});
