import adapterAnApp from '../../protokoll/v1/adapter-an-app.schema.json';
import gemeinsam from '../../protokoll/v1/gemeinsam.schema.json';
import { erstellePruefer } from '../basis/schema';
import type { Wert } from './werte';

export type Recht = 'lesen' | 'schreiben';

export interface Profil {
    name: string;
    raeume: { enum: string; recht: Recht }[];
    karten: { id: string; recht: Recht }[];
    gesperrt: string[];
}

export type Kartentyp = 'lampe' | 'schalter' | 'messwert' | 'thermostat' | 'medien';
type Datentyp = 'boolean' | 'number' | 'string';

export interface Teilart {
    typen: readonly Datentyp[];
    bedienbar: boolean;
    // Ein Regler: Bereich, falls der Datenpunkt keinen nennt, oder 'pflicht', wenn er einen nennen muss. Die Lichtfarbe
    // braucht ihren eigenen: Ohne ihn weiß niemand, wo warm und wo kalt liegt.
    bereich?: { min: number; max: number } | 'pflicht';
    // Schritt, falls der Datenpunkt keinen nennt
    schritt?: number;
}

export interface Kartenart {
    teile: Readonly<Record<string, Teilart>>;
    pflicht: readonly string[];
    // Mehrere Werte auf einer Karte brauchen je eine Bezeichnung
    bezeichnungen?: boolean;
}

const AN_AUS: Teilart = { typen: ['boolean'], bedienbar: true };
const TEXT: Teilart = { typen: ['string'], bedienbar: false };
const SEKUNDEN: Teilart = { typen: ['number'], bedienbar: false };
const ANZEIGE: Teilart = { typen: ['number', 'string', 'boolean'], bedienbar: false };

// KONZEPT-KARTEN.md, Abschnitt 2. Das Schema beschreibt dasselbe für die App; ein Test hält beide gleich.
export const KARTENARTEN: Readonly<Record<Kartentyp, Kartenart>> = {
    lampe: {
        teile: {
            schalten: AN_AUS,
            helligkeit: { typen: ['number'], bedienbar: true, bereich: { min: 0, max: 100 } },
            farbe: { typen: ['string'], bedienbar: true },
            farbtemperatur: { typen: ['number'], bedienbar: true, bereich: 'pflicht' },
        },
        pflicht: [],
    },
    schalter: { teile: { schalten: AN_AUS }, pflicht: ['schalten'] },
    messwert: {
        teile: { wert1: ANZEIGE, wert2: ANZEIGE, wert3: ANZEIGE, wert4: ANZEIGE },
        pflicht: [],
        bezeichnungen: true,
    },
    thermostat: {
        teile: {
            soll: { typen: ['number'], bedienbar: true, bereich: { min: 5, max: 30 }, schritt: 0.5 },
            ist: { typen: ['number'], bedienbar: false },
        },
        pflicht: ['soll'],
    },
    medien: {
        teile: {
            // Als Text idle, paused oder playing, sonst an, solange etwas läuft
            status: { typen: ['string', 'boolean'], bedienbar: false },
            titel: TEXT,
            // Serie oder Interpret
            reihe: TEXT,
            // Staffel oder Album
            album: TEXT,
            // Adresse des Bildes; geladen wird es vom Adapter (bilder.ts), die App erreicht sie unterwegs nicht
            bild: TEXT,
            dauer: SEKUNDEN,
            stelle: SEKUNDEN,
            // In Prozent. Der feine Schritt trägt Sprünge um 30 Sekunden auch in einem langen Film
            spulen: { typen: ['number'], bedienbar: true, bereich: { min: 0, max: 100 }, schritt: 0.01 },
            abspielen: AN_AUS,
            pause: AN_AUS,
            vor: AN_AUS,
            zurueck: AN_AUS,
            schnellvor: AN_AUS,
            schnellzurueck: AN_AUS,
            lautstaerke: { typen: ['number'], bedienbar: true, bereich: { min: 0, max: 100 } },
        },
        pflicht: ['status'],
    },
};
export const KARTENTYPEN = Object.keys(KARTENARTEN) as Kartentyp[];

export interface Karte {
    name: string;
    typ: Kartentyp;
    // ID aus enum.rooms oder leer
    raum: string;
    // Teil auf Datenpunkt-ID
    teile: Record<string, string>;
    bezeichnungen?: Record<string, string>;
    // false: läuft das Gerät, zählt es nicht unter „Gerade an“, etwa ein Hauptschalter. Nur bei KANN_LAUFEN
    geradeAn?: boolean;
}

// Kartentypen, die in der App unter „Gerade an“ stehen können
export const KANN_LAUFEN: readonly Kartentyp[] = ['lampe', 'schalter'];

export const KARTEN_HOECHSTENS = adapterAnApp.$defs.rechteInhalt.properties.karten.maxItems;
export const ETAGEN_HOECHSTENS = adapterAnApp.$defs.rechteInhalt.properties.etagen.maxItems;
export const ETAGENNAME_LAENGE = adapterAnApp.$defs.etage.properties.name.maxLength;
export const ETAGENKURZ_LAENGE = adapterAnApp.$defs.etage.properties.kurz.maxLength;

// Ab dieser Protokollversion kennt die App Etagen und zeigt die Räume in der Reihenfolge des Adapters
export const ETAGEN_SEIT = 5;
// Ab dieser Protokollversion bekommt eine freigegebene App Vermittler und Schlüssel für den Fernzugang
export const FERN_SEIT = 6;
// Ab dieser Protokollversion kennt die App Art und Alter der Messwerte und ob ein Gerät erreichbar ist
export const ARTEN_SEIT = 8;
// Ab dieser Protokollversion erfährt die App, welche Karten nicht unter „Gerade an“ zählen
export const GERADE_AN_SEIT = 9;
// Ab dieser Protokollversion kennt die App Medienkarten und ihre Bilder
export const MEDIEN_SEIT = 11;

// Eine Etage als Objekt <namespace>.etagen.<id>: position ordnet die Etagen von oben nach unten, raeume die Räume darin.
export interface Etage {
    name: string;
    kurz: string;
    position: number;
    raeume: string[];
}
export const NAME_LAENGE = 200;
export const BEZEICHNUNG_LAENGE = 60;
export const PROFILNAME_LAENGE = 60;

export interface Aufzaehlung {
    id: string;
    name: ioBroker.StringOrTranslated;
    mitglieder: string[];
    // ID der Etage, in der der Raum steht
    etage?: string;
}

// Was die App von einer Etage braucht
export interface Etagenkopf {
    id: string;
    name: string;
    kurz: string;
}

const MERKMALE = ['name', 'type', 'unit', 'min', 'max', 'step', 'states', 'write', 'role'] as const;

// Nur was die Auswertung braucht: Der Katalog hält das für jeden Datenpunkt im Speicher.
export type Merkmale = Partial<Pick<ioBroker.StateCommon, (typeof MERKMALE)[number]>> & { ziele?: string[] };

// Wer einen Alias liest oder schreibt, erreicht sein Ziel; Sperren müssen deshalb auch dort greifen.
function aliasziele(alias: unknown): string[] {
    const id = (alias as { id?: unknown } | undefined)?.id;
    const ziele =
        id && typeof id === 'object' ? [(id as { read?: unknown }).read, (id as { write?: unknown }).write] : [id];
    return ziele.filter((z): z is string => typeof z === 'string' && z !== '');
}

// Den Namen nur in der Systemsprache: Namen in allen Sprachen sind rund 70 % des Speichers im Katalog.
export function merkmale(id: string, common: Partial<ioBroker.StateCommon> | undefined, sprache: string): Merkmale {
    const felder: Merkmale = Object.fromEntries(
        MERKMALE.filter(m => common?.[m] !== undefined).map(m => [m, common![m]]),
    );
    const ziele = aliasziele(common?.alias);
    return { ...felder, name: text(common?.name, sprache, id), ...(ziele.length > 0 ? { ziele } : {}) };
}

export interface Objektquelle {
    readonly sprache: string;
    // <namespace>.apps
    readonly eigeneApps: string;
    profil(profilId: string): Profil | undefined;
    // Nach ID sortiert
    karten(): [string, Karte][];
    // Nach Etagen, darin wie im Admin geordnet; Räume ohne Etage zuletzt nach Namen
    raeume(): Aufzaehlung[];
    // Von oben nach unten
    etagen(): Etagenkopf[];
    datenpunkt(id: string): Merkmale | undefined;
}

// Was ein Messwert bedeutet. technik gehört zum Sensor selbst und steht in der App nur in den Einzelheiten.
export type Wertart =
    | 'temperatur'
    | 'feuchte'
    | 'bewegung'
    | 'offen'
    | 'helligkeit'
    | 'helligkeit_roh'
    | 'luftdruck'
    | 'co2'
    | 'rauch'
    | 'wasser'
    | 'technik';

const TECHNIK = /^(device_?temperature|link_?quality|rssi|voltage|battery|batterie)$/;

// Nach Rolle, ID und Einheit; undefined, wenn es nicht sicher ist. „contact“ von Zigbee2MQTT ist an, wenn zu ist, und
// bleibt deshalb ohne Art; „opened“ daneben trägt die Rolle.
export function wertart(id: string, m: Merkmale): Wertart | undefined {
    const letztes = id.slice(id.lastIndexOf('.') + 1).toLowerCase();
    const rolle = typeof m.role === 'string' ? m.role : '';
    if (TECHNIK.test(letztes) || rolle === 'value.battery') {
        return 'technik';
    }
    if (m.type === 'boolean') {
        if (rolle.startsWith('sensor.motion') || /^(pir_detection|(occupancy|presence|motion)(_\d+)?)$/.test(letztes)) {
            return 'bewegung';
        }
        if (rolle === 'sensor.window' || rolle === 'sensor.door' || rolle === 'sensor.contact') {
            return 'offen';
        }
        if (rolle.startsWith('sensor.alarm.fire') || letztes === 'smoke') {
            return 'rauch';
        }
        return rolle.startsWith('sensor.alarm.flood') || letztes === 'water_leak' ? 'wasser' : undefined;
    }
    if (m.type !== 'number') {
        return undefined;
    }
    const einheit = typeof m.unit === 'string' ? m.unit.replace(/ /g, '').toLowerCase() : '';
    if (letztes === 'illuminance_raw') {
        return 'helligkeit_roh';
    }
    if (einheit === '°c' || einheit === '°f') {
        return 'temperatur';
    }
    if (rolle.startsWith('value.humidity')) {
        return 'feuchte';
    }
    if (einheit === 'lux' || einheit === 'lx') {
        return 'helligkeit';
    }
    if (rolle.startsWith('value.pressure') && (einheit === 'hpa' || einheit === 'mbar')) {
        return 'luftdruck';
    }
    return rolle === 'value.co2' ? 'co2' : undefined;
}

// Datenpunkt, an dem die App sieht, ob das Gerät erreichbar ist: solange er gut ist
export interface Erreichbar {
    id: string;
    gut: boolean | string;
}

export interface Kartenteil {
    id: string;
    typ: Datentyp;
    einheit?: string;
    min?: number;
    max?: number;
    schritt?: number;
    auswahl?: Record<string, string>;
    recht: Recht;
    name?: string;
    art?: Wertart;
}

export interface Karteneintrag {
    id: string;
    name: string;
    typ: Kartentyp;
    raum?: string;
    teile: Record<string, Kartenteil>;
    erreichbar?: Erreichbar;
    // Nur, wenn die Karte dort nicht zählen soll
    geradeAn?: false;
}

export interface Raum {
    id: string;
    name: string;
    etage?: string;
}

export interface Rechteinhalt {
    profil: string;
    raeume: Raum[];
    etagen?: Etagenkopf[];
    karten: Karteneintrag[];
}

// Ältere Apps trennen bei unbekannten Feldern: Vor Protokoll 5 bekommen sie Räume ohne Etage und keine Etagen, vor 8
// weder Art noch Erreichbarkeit, vor 9 keine Ausnahmen von „Gerade an“, vor 11 keine Medien.
export function inhaltFuer(alles: Rechteinhalt, version: number): Rechteinhalt {
    const inhalt = version >= MEDIEN_SEIT ? alles : ohneMedien(alles);
    if (version >= GERADE_AN_SEIT) {
        return inhalt;
    }
    const ohneAusnahmen = inhalt.karten.map(({ geradeAn: _geradeAn, ...karte }) => karte);
    if (version >= ARTEN_SEIT) {
        return { ...inhalt, karten: ohneAusnahmen };
    }
    const karten = ohneAusnahmen.map(({ erreichbar: _erreichbar, ...karte }) => ({
        ...karte,
        teile: Object.fromEntries(Object.entries(karte.teile).map(([teil, { art: _art, ...t }]) => [teil, t])),
    }));
    if (version >= ETAGEN_SEIT) {
        return { ...inhalt, karten };
    }
    const { etagen: _etagen, ...rest } = { ...inhalt, karten };
    return { ...rest, raeume: inhalt.raeume.map(({ etage: _etage, ...raum }) => raum) };
}

// Räume und Etagen, in denen nur Medien stehen, fallen mit weg
function ohneMedien(inhalt: Rechteinhalt): Rechteinhalt {
    const karten = inhalt.karten.filter(k => k.typ !== 'medien');
    if (karten.length === inhalt.karten.length) {
        return inhalt;
    }
    const belegt = new Set(karten.map(k => k.raum));
    const raeume = inhalt.raeume.filter(r => belegt.has(r.id));
    const etagen = new Set(raeume.map(r => r.etage));
    return {
        ...inhalt,
        raeume,
        ...(inhalt.etagen ? { etagen: inhalt.etagen.filter(e => etagen.has(e.id)) } : {}),
        karten,
    };
}

const RANG: Record<Recht, number> = { lesen: 1, schreiben: 2 };
const FEST_GESPERRT = ['system'];

const hoeher = (a: Recht | undefined, b: Recht): Recht => (a && RANG[a] >= RANG[b] ? a : b);

const pruefeObjektId = erstellePruefer({ $ref: `${gemeinsam.$id}#/$defs/objektId` }, [gemeinsam]);
const kennung = { $ref: `${gemeinsam.$id}#/$defs/kennung` };
const rechtwahl = { enum: ['lesen', 'schreiben'] };

const pruefeProfil = erstellePruefer(
    {
        type: 'object',
        required: ['name', 'raeume', 'karten', 'gesperrt'],
        properties: {
            name: { type: 'string', minLength: 1, maxLength: PROFILNAME_LAENGE },
            raeume: {
                type: 'array',
                items: {
                    type: 'object',
                    required: ['enum', 'recht'],
                    properties: { enum: { type: 'string', pattern: '^enum\\.rooms\\.' }, recht: rechtwahl },
                },
            },
            karten: {
                type: 'array',
                items: { type: 'object', required: ['id', 'recht'], properties: { id: kennung, recht: rechtwahl } },
            },
            gesperrt: { type: 'array', items: kennung },
        },
    },
    [gemeinsam],
);

const pruefeEtage = erstellePruefer(
    {
        type: 'object',
        required: ['name', 'kurz', 'position', 'raeume'],
        properties: {
            name: { type: 'string', minLength: 1, maxLength: ETAGENNAME_LAENGE, pattern: '\\S' },
            kurz: { type: 'string', minLength: 1, maxLength: ETAGENKURZ_LAENGE, pattern: '\\S' },
            position: { type: 'integer', minimum: 0, maximum: 1000 },
            raeume: {
                type: 'array',
                maxItems: 1000,
                uniqueItems: true,
                items: {
                    allOf: [
                        { $ref: `${gemeinsam.$id}#/$defs/objektId` },
                        { type: 'string', pattern: '^enum\\.rooms\\.' },
                    ],
                },
            },
        },
    },
    [gemeinsam],
);

export function alsEtage(native: unknown): Etage | string[] {
    const fehler = pruefeEtage(native);
    return fehler.length > 0 ? fehler : (native as Etage);
}

export function alsProfil(native: unknown): Profil | string[] {
    const fehler = pruefeProfil(native);
    return fehler.length > 0 ? fehler : (native as Profil);
}

// Je Typ nur seine Teile; welcher Datenpunkt passt, hängt vom Datenpunkt ab und wird bei jeder Berechnung geprüft.
const pruefeKarte = erstellePruefer(
    {
        type: 'object',
        required: ['name', 'typ', 'raum', 'teile'],
        properties: {
            name: { type: 'string', minLength: 1, maxLength: NAME_LAENGE },
            typ: { enum: KARTENTYPEN },
            raum: {
                anyOf: [
                    { const: '' },
                    {
                        allOf: [
                            { $ref: `${gemeinsam.$id}#/$defs/objektId` },
                            { type: 'string', pattern: '^enum\\.rooms\\.' },
                        ],
                    },
                ],
            },
        },
        oneOf: KARTENTYPEN.map(typ => {
            const art = KARTENARTEN[typ];
            const je = (schema: object): Record<string, object> =>
                Object.fromEntries(Object.keys(art.teile).map(teil => [teil, schema]));
            return {
                type: 'object',
                properties: {
                    typ: { const: typ },
                    teile: {
                        type: 'object',
                        additionalProperties: false,
                        minProperties: 1,
                        required: art.pflicht,
                        properties: je({ $ref: `${gemeinsam.$id}#/$defs/objektId` }),
                    },
                    bezeichnungen: art.bezeichnungen
                        ? {
                              type: 'object',
                              additionalProperties: false,
                              properties: je({ type: 'string', maxLength: BEZEICHNUNG_LAENGE }),
                          }
                        : false,
                    geradeAn: KANN_LAUFEN.includes(typ) ? { type: 'boolean' } : false,
                },
            };
        }),
    },
    [gemeinsam],
);

export function alsKarte(native: unknown): Karte | string[] {
    const fehler = pruefeKarte(native);
    return fehler.length > 0 ? fehler : (native as Karte);
}

const pruefeKennung = erstellePruefer(kennung, [gemeinsam]);
export const istKennung = (id: unknown): id is string => pruefeKennung(id).length === 0;

const zahl = (w: unknown): number | undefined => (typeof w === 'number' && Number.isFinite(w) ? w : undefined);

export interface Bereich {
    min: number;
    max: number;
    schritt?: number;
}

// Fertig für Regler in App und Admin. Ohne eigenen Schritt ganze Schritte, sobald der Bereich das hergibt: Sonst
// schickten Regler Werte wie 34,271 % (G3).
export function bereich(art: Teilart, m: Pick<Merkmale, 'min' | 'max' | 'step'>): Bereich | undefined {
    if (!art.bereich) {
        return undefined;
    }
    const vorgabe = art.bereich === 'pflicht' ? undefined : art.bereich;
    const min = zahl(m.min) ?? vorgabe?.min;
    const max = zahl(m.max) ?? vorgabe?.max;
    if (min === undefined || max === undefined || min >= max) {
        return undefined;
    }
    const eigener = zahl(m.step);
    const schritt = eigener !== undefined && eigener > 0 ? eigener : (art.schritt ?? (max - min >= 10 ? 1 : undefined));
    return { min, max, ...(schritt !== undefined ? { schritt } : {}) };
}

export function text(name: ioBroker.StringOrTranslated | undefined, sprache: string, ersatz: string): string {
    if (typeof name === 'string') {
        return name;
    }
    const uebersetzt = name?.[sprache as ioBroker.Languages] ?? name?.en ?? Object.values(name ?? {})[0];
    return typeof uebersetzt === 'string' ? uebersetzt : ersatz;
}

// common.states gibt es als Objekt, als Liste und in alten Adaptern als Text "0:aus;1:an".
function auswahl(states: unknown): Record<string, string> | undefined {
    let paare: [string, unknown][] = [];
    if (typeof states === 'string') {
        paare = states
            .split(';')
            .filter(teil => teil.includes(':'))
            .map(teil => [teil.slice(0, teil.indexOf(':')), teil.slice(teil.indexOf(':') + 1)]);
    } else if (Array.isArray(states)) {
        paare = states.map((t, i) => [String(i), t]);
    } else if (states && typeof states === 'object') {
        paare = Object.entries(states);
    }
    const ergebnis = paare
        .filter(([, t]) => typeof t === 'string' || typeof t === 'number' || typeof t === 'boolean')
        .slice(0, 200)
        .map(([w, t]) => [w, String(t).slice(0, 200)]);
    return ergebnis.length > 0 ? Object.fromEntries(ergebnis) : undefined;
}

const kurz = (w: unknown, laenge: number): string | undefined =>
    typeof w === 'string' && w !== '' ? w.slice(0, laenge) : undefined;

// Kürzt auf die Grenzen des Schemas: Die App trennt bei jeder Abweichung. Nur für Datenpunkte, die zum Teil passen.
function beschreibe(id: string, m: Merkmale, art: Teilart, recht: Recht, name: string | undefined): Kartenteil {
    const regler = bereich(art, m);
    const felder = {
        einheit: kurz(m.unit, 30),
        min: regler?.min,
        max: regler?.max,
        schritt: regler?.schritt,
        // Text zu einem Wert braucht nur, was angezeigt wird
        auswahl: art.bedienbar ? undefined : auswahl(m.states),
        name: name?.slice(0, NAME_LAENGE),
        // Nur Messwerte haben eine Bezeichnung und eine Art
        art: name === undefined ? undefined : wertart(id, m),
    };
    return {
        id,
        typ: m.type as Datentyp,
        ...Object.fromEntries(Object.entries(felder).filter(([, w]) => w !== undefined)),
        recht,
    };
}

export const liegtUnter = (id: string, praefix: string): boolean => id === praefix || id.startsWith(`${praefix}.`);

const betrifft = (id: string, m: Merkmale | undefined, praefixe: string[]): boolean =>
    [id, ...(m?.ziele ?? [])].some(i => praefixe.some(p => liegtUnter(i, p)));

// Warum ein Datenpunkt nicht als Teil auf die Karte kommt. Als Art, damit die Kartenseite ihn in ihrer Sprache nennt.
export type Teilmangel =
    | { art: 'id' }
    | { art: 'fehlt' }
    | { art: 'system' }
    | { art: 'typ'; ist: string; erwartet: readonly string[] }
    | { art: 'bereich' };

// undefined, wenn er passt
function teilmangel(dp: string, m: Merkmale | undefined, art: Teilart): Teilmangel | undefined {
    if (pruefeObjektId(dp).length > 0) {
        return { art: 'id' };
    }
    if (!m) {
        return { art: 'fehlt' };
    }
    if (betrifft(dp, m, FEST_GESPERRT)) {
        return { art: 'system' };
    }
    if (!art.typen.includes(m.type as Datentyp)) {
        return { art: 'typ', ist: String(m.type), erwartet: art.typen };
    }
    if (art.bereich && bereich(art, m) === undefined) {
        return { art: 'bereich' };
    }
    return undefined;
}

function mangeltext(m: Teilmangel): string {
    switch (m.art) {
        case 'id':
            return 'ID ungültig';
        case 'fehlt':
            return 'Datenpunkt fehlt';
        case 'system':
            return 'unter system, nie freigegeben';
        case 'typ':
            return `Typ ${m.ist} statt ${m.erwartet.join(' oder ')}`;
        case 'bereich':
            return 'min und max fehlen oder passen nicht';
    }
}

export interface Kartenmaengel {
    // Je Teil mit unpassendem Datenpunkt
    teile: Record<string, Teilmangel>;
    // fehlt: Die Karte erreicht kein Handy. teilweise: Ihr fehlen Teile.
    folge?: 'fehlt' | 'teilweise';
}

export function maengelDerKarte(karte: Karte, datenpunkt: (id: string) => Merkmale | undefined): Kartenmaengel {
    const art = KARTENARTEN[karte.typ];
    const teile: Record<string, Teilmangel> = {};
    for (const [teil, dp] of Object.entries(karte.teile)) {
        const mangel = teilmangel(dp, datenpunkt(dp), art.teile[teil]);
        if (mangel) {
            teile[teil] = mangel;
        }
    }
    const bleiben = Object.keys(karte.teile).filter(teil => !teile[teil]);
    const folge =
        bleiben.length === 0 || art.pflicht.some(p => !bleiben.includes(p))
            ? 'fehlt'
            : bleiben.length < Object.keys(karte.teile).length
              ? 'teilweise'
              : undefined;
    return { teile, ...(folge ? { folge } : {}) };
}

// Für das Log beim Start: Was an den Karten nicht passt, damit ein unpassender Datenpunkt nicht still auf dem Handy fehlt.
export function kartenmaengel(quelle: Pick<Objektquelle, 'karten' | 'datenpunkt'>): string[] {
    const maengel: string[] = [];
    for (const [id, karte] of quelle.karten()) {
        const { teile, folge } = maengelDerKarte(karte, dp => quelle.datenpunkt(dp));
        if (!folge) {
            continue;
        }
        const liste = Object.entries(teile)
            .map(([teil, m]) => `${teil} ${karte.teile[teil]}: ${mangeltext(m)}`)
            .join('; ');
        const satz = folge === 'fehlt' ? 'fehlt auf den Handys' : 'zeigt nicht alle Teile';
        maengel.push(`Karte „${karte.name}“ (${id}) ${satz}: ${liste}`);
    }
    return maengel;
}

/** Was eine App sehen und schreiben darf, nach KONZEPT-KARTEN.md, Abschnitt 4. */
export class Rechtestand {
    private readonly rechte = new Map<string, Recht>();
    // Was die App je Datenpunkt bedienen darf, so wie sie es mit der Karte erfahren hat
    private readonly grenzen = new Map<string, { min?: number; max?: number; farbe: boolean }[]>();

    public constructor(public readonly inhalt: Rechteinhalt) {
        // Steht ein Datenpunkt in mehreren Karten, gilt das höchste Recht.
        for (const karte of inhalt.karten) {
            if (karte.erreichbar) {
                this.rechte.set(karte.erreichbar.id, hoeher(this.rechte.get(karte.erreichbar.id), 'lesen'));
            }
            for (const [teil, t] of Object.entries(karte.teile)) {
                this.rechte.set(t.id, hoeher(this.rechte.get(t.id), t.recht));
                if (t.recht === 'schreiben') {
                    const liste = this.grenzen.get(t.id) ?? [];
                    liste.push({ min: t.min, max: t.max, farbe: karte.typ === 'lampe' && teil === 'farbe' });
                    this.grenzen.set(t.id, liste);
                }
            }
        }
    }

    public recht(id: string): Recht | undefined {
        return this.rechte.get(id);
    }

    // Passt der Wert zu einer der Karten, über die die App den Datenpunkt bedient? Bereiche ohne min und max am
    // Datenpunkt kommen aus der Kartenart, etwa 5 bis 30 °C; die App bekommt sie genannt, ioBroker kennt sie nicht.
    public passt(id: string, val: Wert): boolean {
        return (this.grenzen.get(id) ?? []).some(g => {
            if (typeof val === 'number') {
                return (g.min === undefined || val >= g.min) && (g.max === undefined || val <= g.max);
            }
            return !g.farbe || (typeof val === 'string' && /^#[0-9A-Fa-f]{6}$/.test(val));
        });
    }

    public get anzahlDatenpunkte(): number {
        return this.rechte.size;
    }

    public static leer(): Rechtestand {
        return new Rechtestand({ profil: '', raeume: [], etagen: [], karten: [] });
    }
}

// Anrufe und Benachrichtigungen der Apps gibt nur eine Einzelfreigabe frei: Ein Raum ist dafür zu grob.
// Handydaten jeder Instanz, nicht nur der eigenen: Mit zwei Instanzen gäbe sonst ein Raum die der anderen frei
const HANDYDATEN = /^myzel-app\.\d+\.apps(\.|$)/;
export const istHandydatum = (id: string, eigeneApps: string): boolean =>
    liegtUnter(id, eigeneApps) || HANDYDATEN.test(id);

const ERREICHBAR: [string, 'boolean' | 'string', boolean | string][] = [
    ['available', 'boolean', true],
    ['online', 'boolean', true],
    ['reachable', 'boolean', true],
    ['UNREACH', 'boolean', false],
    ['0.UNREACH', 'boolean', false],
];

// Sucht vom Datenpunkt aufwärts bis zum Gerät (Adapter, Instanz, Gerät). Handydaten bleiben außen vor.
export function erreichbarkeit(
    dp: string,
    quelle: Pick<Objektquelle, 'datenpunkt' | 'eigeneApps'>,
): Erreichbar | undefined {
    const stufen = dp.split('.');
    for (let n = stufen.length - 1; n >= 3; n--) {
        const geraet = stufen.slice(0, n).join('.');
        const namen: typeof ERREICHBAR = dp.startsWith('bshb.')
            ? [...ERREICHBAR, ['status', 'string', 'AVAILABLE']]
            : ERREICHBAR;
        for (const [name, typ, gut] of namen) {
            const id = `${geraet}.${name}`;
            if (
                id !== dp &&
                quelle.datenpunkt(id)?.type === typ &&
                !istHandydatum(id, quelle.eigeneApps) &&
                pruefeObjektId(id).length === 0
            ) {
                return { id, gut };
            }
        }
    }
    return undefined;
}

export const istPersoenlich = (karte: Karte, quelle: Pick<Objektquelle, 'eigeneApps' | 'datenpunkt'>): boolean =>
    Object.values(karte.teile).some(dp =>
        [dp, ...(quelle.datenpunkt(dp)?.ziele ?? [])].some(i => istHandydatum(i, quelle.eigeneApps)),
    );

// Was eine App mit diesem Profil sieht: je Karte schreiben, wenn sie ein bedienbares Teil hat, sonst lesen
export function sicht(profil: Profil, quelle: Objektquelle): Record<string, Recht> {
    return Object.fromEntries(
        berechneRechte(profil, quelle).inhalt.karten.map(k => [
            k.id,
            Object.values(k.teile).some(t => t.recht === 'schreiben') ? 'schreiben' : 'lesen',
        ]),
    );
}

// Ohne Profil sieht eine App nichts.
export function rechteFuer(profilId: string, quelle: Objektquelle): Rechtestand {
    const profil = istKennung(profilId) ? quelle.profil(profilId) : undefined;
    return profil ? berechneRechte(profil, quelle) : Rechtestand.leer();
}

export function berechneRechte(profil: Profil, quelle: Objektquelle): Rechtestand {
    const raumrecht = new Map<string, Recht>();
    profil.raeume.forEach(r => raumrecht.set(r.enum, hoeher(raumrecht.get(r.enum), r.recht)));
    const einzeln = new Map<string, Recht>();
    profil.karten.forEach(k => einzeln.set(k.id, hoeher(einzeln.get(k.id), k.recht)));
    const gesperrt = new Set(profil.gesperrt);
    const raeume = new Map(quelle.raeume().map(r => [r.id, r]));

    const karten: Karteneintrag[] = [];
    for (const [id, karte] of quelle.karten()) {
        if (karten.length >= KARTEN_HOECHSTENS) {
            break;
        }
        if (gesperrt.has(id)) {
            continue;
        }
        const raum = raeume.has(karte.raum) ? karte.raum : undefined;
        const recht = einzeln.get(id) ?? (raum && !istPersoenlich(karte, quelle) ? raumrecht.get(raum) : undefined);
        const eintrag = recht && kartenEintrag(id, karte, recht, raum, quelle);
        if (eintrag) {
            karten.push(eintrag);
        }
    }

    const sichtbar = new Set(karten.map(k => k.raum));
    const sichtbareRaeume = [...raeume.values()]
        .filter(r => sichtbar.has(r.id) && pruefeObjektId(r.id).length === 0)
        .map(r => ({
            id: r.id,
            name: text(r.name, quelle.sprache, r.id).slice(0, NAME_LAENGE),
            ...(r.etage ? { etage: r.etage } : {}),
        }));
    const mitRaum = new Set(sichtbareRaeume.map(r => r.etage));
    return new Rechtestand({
        profil: profil.name,
        raeume: sichtbareRaeume,
        etagen: quelle.etagen().filter(e => mitRaum.has(e.id)),
        karten,
    });
}

function kartenEintrag(
    id: string,
    karte: Karte,
    recht: Recht,
    raum: string | undefined,
    quelle: Objektquelle,
): Karteneintrag | undefined {
    const art = KARTENARTEN[karte.typ];
    const teile: Record<string, Kartenteil> = {};
    for (const [teil, teilart] of Object.entries(art.teile)) {
        const dp = karte.teile[teil];
        const m = dp === undefined ? undefined : quelle.datenpunkt(dp);
        if (dp === undefined || !m || teilmangel(dp, m, teilart) !== undefined) {
            continue;
        }
        const teilrecht = recht === 'schreiben' && teilart.bedienbar && m.write !== false ? 'schreiben' : 'lesen';
        const name = art.bezeichnungen ? karte.bezeichnungen?.[teil] || text(m.name, quelle.sprache, dp) : undefined;
        teile[teil] = beschreibe(dp, m, teilart, teilrecht, name);
    }
    if (Object.keys(teile).length === 0 || art.pflicht.some(p => !teile[p])) {
        return undefined;
    }
    // Ein ausgeschalteter Fernseher ist nicht gestört: Bei ihm läuft nichts
    const erreichbar = karte.typ === 'medien' ? undefined : erreichbarkeit(Object.values(teile)[0].id, quelle);
    return {
        id,
        name: karte.name.slice(0, NAME_LAENGE),
        typ: karte.typ,
        ...(raum ? { raum } : {}),
        teile,
        ...(erreichbar ? { erreichbar } : {}),
        ...(karte.geradeAn === false ? { geradeAn: false } : {}),
    };
}
