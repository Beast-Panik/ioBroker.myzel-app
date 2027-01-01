import { isDeepStrictEqual } from 'node:util';
import adapterAnApp from '../../protokoll/v1/adapter-an-app.schema.json';
import appAnAdapter from '../../protokoll/v1/app-an-adapter.schema.json';
import gemeinsam from '../../protokoll/v1/gemeinsam.schema.json';
import type { Anmeldeziel, Zugangspruefung } from '../basis/anmeldung';
import { GRENZEN, type Grenzen, type Protokoll } from '../basis/grenzen';
import { SCHLIESSCODE, type Verbindung, type Weg } from '../basis/kern';
import { appSchluessel } from '../basis/fernschluessel';
import { neueAppId, neuerZugang, passtZuHash, sha256 } from '../basis/kodierung';
import { Nachrichtenpruefer } from '../basis/schema';
import { Eimer } from '../basis/schutz';
import { Bildholer } from './bilder';
import { GRUNDRISS_SEIT, type Grundriss, planFuer, platz } from './grundriss';
import { SCHARF_SEIT, Scharf, type Scharfablage } from './scharf';
import { ALARM_SEIT, Alarm, type Alarmablage, type Alarmeinstellung, type Alarmstand, liesMelder } from './alarm';
import type { Fernsehkopplung, Hallo, Koppeln, Kopplung, Kopplungsanfrage } from './anmeldetypen';
import { DARSTELLUNG_SEIT, type Darstellung, alsDarstellung } from './darstellung';
import type { Handyeimer } from './handydaten';
import { Anwesenheit, Handyeingang, meldeZonenAus, neueHandyeimer } from './handydaten';
import { Hinweise } from './hinweise';
import type { Katalog, Objektaenderung } from './katalog';
import { type AppDaten, type Appablage, type Appstand, type Handydaten, appIdAus } from './objekte';
import { ARTEN_SEIT, FERN_SEIT, type Rechtestand, inhaltFuer, rechteFuer } from './rechte';
import { Sitzung } from './sitzung';
import { Nachsender } from './nachsenden';
import { Abostelle, type Wert, Werteversand, type Zustandsquelle } from './werte';
import { WETTERQUELLE, WETTER_SEIT, type Wetter, liesWetter } from './wetter';
import {
    type Mittelpunktvorschlag,
    VORSCHLAG_MS,
    ZONEN_SEIT,
    grundText,
    handydatenFuer,
    zonenDerApp,
    zonenFuer,
} from './zonen';

const NEUBERECHNUNG_MS = 2000;

// Je Sitzung; ein Raum zeigt selten mehr als zwei Bilder, sie wechseln mit dem Titel
const BILDER_JE_SEKUNDE = 2;
const BILDER_STOSS = 20;

// Alle, die der Adapter spricht; er antwortet in der Version der App.
export const PROTOKOLLVERSIONEN: number[] = gemeinsam.$defs.version.enum;
export const NEUESTE_VERSION = Math.max(...PROTOKOLLVERSIONEN);

// versionen nur für Tests, die einen älteren Adapter nachstellen
export const appPruefer = (versionen = PROTOKOLLVERSIONEN): Nachrichtenpruefer =>
    new Nachrichtenpruefer(appAnAdapter, [gemeinsam], versionen);

export const adapterPruefer = (): Nachrichtenpruefer =>
    new Nachrichtenpruefer(adapterAnApp, [gemeinsam], PROTOKOLLVERSIONEN);

export interface DienstOptionen {
    adapterId: string;
    namespace: string;
    ablage: Appablage;
    pruefer: Nachrichtenpruefer;
    kopplung: Kopplung;
    log: Protokoll;
    adressen: () => string[];
    katalog: Katalog;
    zustaende: Zustandsquelle;
    nachlaufMs: number;
    textLaenge: number;
    hinweisFristMs: number;
    grenzen?: Grenzen;
    neuberechnungMs?: number;
    // Vermittler und Geheimnis, wenn eine Adresse eingetragen ist
    fernzugang?: () => Fernzugang | undefined;
    // Ohne: kein Alarm. scharf ohne: Die App zeigt nicht, ob er scharf ist
    alarm?: Alarmeinstellung & { ablage: Alarmablage; scharf?: Scharfablage };
    // Ohne: keiner hochgeladen
    grundriss?: Grundriss;
}

export interface Fernzugang {
    adresse: string;
    geheimnis: string;
}

// Was eine freigegebene App in willkommen und rechte bekommt (adapter-an-app.schema.json, rechteInhalt.fern)
interface Ferndaten {
    adresse: string;
    schluessel: string;
    pingS: number;
    totS: number;
}

// Ob ein Zugang laut Objekt der App gilt. Fehlt das Objekt oder passt der Zugang nicht zum Hash darin, gilt er nicht,
// auch wenn der Rest beschädigt ist. Sonst heißt beschädigt nur: vorerst nicht, die App behält ihre Kopplung.
type Zugangslage = { art: 'ok'; daten: AppDaten } | { art: Exclude<Zugangspruefung, 'ok'> };

function zugangslage(stand: Appstand, passt: (zugangHash: string) => boolean): Zugangslage {
    if (stand.art === 'fehlt') {
        return { art: 'unbekannt' };
    }
    const hash = stand.art === 'da' ? stand.daten.zugangHash : stand.zugangHash;
    if (hash !== undefined && !passt(hash)) {
        return { art: 'falsch' };
    }
    return stand.art === 'da' ? { art: 'ok', daten: stand.daten } : { art: 'beschaedigt' };
}

const darstellungFuer = (daten: AppDaten, version: number): Darstellung | undefined =>
    version >= DARSTELLUNG_SEIT && daten.art === 'fernseher' ? alsDarstellung(daten.darstellung) : undefined;

interface Angemeldet {
    sitzung: Sitzung;
    werte: Werteversand;
    handy: Handyeingang;
    zugangHash: string;
    // Ein Fernseher sagt nichts darüber, ob jemand zu Hause ist (KONZEPT-TV.md, Abschnitt 6)
    anwesenheit: boolean;
    version: number;
    fern?: Ferndaten;
    wetter?: Wetter;
    darstellung?: Darstellung;
    // Ob die App vom Alarm erfährt; erst nach willkommen gesetzt
    alarm: boolean;
    // Der Grundriss, den sie zuletzt bekam; undefined: keinen
    plan?: object;
    // Was die App zuletzt als Freigabe bekommen hat; handy.handydaten kann schon enger sein (appGeaendert)
    handydaten: Handydaten;
}

export class Dienst implements Anmeldeziel<Hallo> {
    private readonly sitzungen = new Map<string, Angemeldet>();
    // Eimer der Anmeldungen je App, nur für Apps mit gültigem Zugang
    private readonly anmeldungen = new Map<string, { marken: number; zeit: number; gemeldet: boolean }>();
    private readonly abostelle: Abostelle;
    // Einer für alle Apps, sonst sendete eine nach, was die andere überholt hat
    private readonly nachsender: Nachsender;
    private readonly bilder: Bildholer;
    private readonly anwesenheit: Anwesenheit;
    private readonly hinweise: Hinweise;
    // Je App der letzte Vorschlag für einen Mittelpunkt, nur im Speicher (KONZEPT-ZONEN.md, Abschnitt 17.7)
    private readonly vorschlaege = new Map<string, Mittelpunktvorschlag & { bis: number }>();
    // Mengen der Handydaten je App über alle Sitzungen; eine App, die immer wieder neu verbindet, bekäme sonst jedes Mal
    // einen vollen Stoß
    private readonly handyeimer = new Map<string, Handyeimer>();
    private vorgemerkt?: NodeJS.Timeout;
    private neuberechnung: Promise<void> = Promise.resolve();
    private beendet = false;
    private wetter?: Wetter;
    private wetterfrist?: NodeJS.Timeout;
    private readonly alarm?: Alarm;
    private readonly scharf?: Scharf;
    private grundriss?: Grundriss;

    public constructor(private readonly o: DienstOptionen) {
        this.abostelle = new Abostelle(o.zustaende);
        this.nachsender = new Nachsender(o.zustaende, o.log);
        this.bilder = new Bildholer(o.log);
        this.anwesenheit = new Anwesenheit({ ablage: o.ablage, nachlaufMs: o.nachlaufMs, log: o.log });
        this.hinweise = new Hinweise({
            ablage: o.ablage,
            log: o.log,
            fristMs: o.hinweisFristMs,
            verbindung: appId => this.sitzungen.get(appId)?.sitzung.verbindung,
        });
        this.alarm = o.alarm && this.neuerAlarm(o.alarm);
        this.scharf = o.alarm?.scharf && this.neuesScharf(o.alarm.scharf);
        this.grundriss = o.grundriss;
        o.katalog.beiAenderung(() => this.vormerken());
        o.katalog.beiApp((appId, objekt) => this.appGeaendert(appId, objekt));
    }

    // Ausschalten im Admin gilt sofort, nicht erst mit der Neuberechnung nach rund 2 s: Danach schreibt der Adapter von
    // der Datenart nichts mehr, auch keinen Standort. Einschalten kommt mit der Neuberechnung und ihrer Prüfung.
    private appGeaendert(appId: string, objekt: Objektaenderung): void {
        const handy = this.sitzungen.get(appId)?.handy;
        if (!handy) {
            return;
        }
        const native: unknown = objekt?.type === 'device' ? objekt.native : undefined;
        const neu: unknown =
            native && typeof native === 'object' ? (native as { handydaten?: unknown }).handydaten : {};
        const an = (art: string): boolean =>
            !!neu && typeof neu === 'object' && (neu as Record<string, unknown>)[art] === true;
        handy.schraenkeEin(an, objekt ? 'admin' : 'entfernt');
    }

    // Adresse oder Geheimnis des Fernzugangs neu: Jede App bekommt den neuen Stand wie bei neuen Rechten.
    public fernzugangGeaendert(): void {
        this.vormerken();
    }

    // Neu hochgeladen, anders zugeordnet oder gelöscht
    public grundrissGeaendert(g: Grundriss | undefined): void {
        this.grundriss = g;
        this.vormerken();
    }

    // Die Vorschläge der letzten 15 Minuten, der neueste zuerst
    public mittelpunktvorschlaege(jetzt = Date.now()): Mittelpunktvorschlag[] {
        for (const [appId, v] of this.vorschlaege) {
            if (v.bis <= jetzt) {
                this.vorschlaege.delete(appId);
            }
        }
        return [...this.vorschlaege.values()].sort((a, b) => b.zeit - a.zeit).map(({ bis: _bis, ...v }) => v);
    }

    // Weg je angemeldeter App
    public verbindungen(): Map<string, Weg> {
        return new Map([...this.sitzungen].map(([appId, a]) => [appId, a.sitzung.verbindung.herkunft.weg]));
    }

    public geaendert(id: string, state: ioBroker.State | null | undefined): void {
        this.abostelle.geaendert(id, state);
        if (id === WETTERQUELLE) {
            this.nimmWetter(state);
        }
        // Was der Adapter selbst schrieb, kommt verspätet zurück und löste den Alarm nach der Entwarnung wieder aus
        if (state && this.alarm && state.from !== `system.adapter.${this.o.namespace}`) {
            if (id === `${this.o.namespace}.alarm.seit`) {
                this.alarm.merkeSeit(state.val);
            } else if (id === `${this.o.namespace}.alarm.aktiv`) {
                this.alarm.setze(state.val === true, state.from.replace(/^system\.adapter\./, ''));
            } else if (id === `${this.o.namespace}.alarm.scharf` || id === `${this.o.namespace}.alarm.abwesend`) {
                const mitGehzeit = id.endsWith('.abwesend');
                this.scharf?.setze(state.val === true, state.from.replace(/^system\.adapter\./, ''), mitGehzeit);
            }
        }
        // ack=true schreibt der Adapter selbst, wenn ein Hinweis angezeigt wurde
        const hinweisFuer = state && !state.ack ? appIdAus(this.o.namespace, id, 'hinweis.senden') : undefined;
        if (state && hinweisFuer) {
            this.hinweise.neu(hinweisFuer, state);
        }
    }

    // Beim Start ist keine App verbunden, auch wenn der letzte Lauf das nicht mehr schreiben konnte. weg ist leer,
    // solange die App nicht verbunden ist; sonst zeigte der Gerätemanager den alten Weg.
    public async starte(): Promise<void> {
        const appIds = await this.o.ablage.alle();
        for (const appId of appIds) {
            await this.o.ablage.schreibe(appId, { online: false, weg: '' });
            await this.o.ablage.richteEin(appId);
        }
        await this.anwesenheit.starte(appIds);
        await this.hinweise.starte(appIds);
        await this.alarm?.starte();
        await this.scharf?.starte();
    }

    // Erst nach dem Abonnieren von hinweis.senden, sonst ginge ein Hinweis aus der Zeit dazwischen verloren.
    public async holeHinweiseNach(): Promise<void> {
        await this.hinweise.holeNach(await this.o.ablage.alle());
    }

    public beende(): void {
        this.beendet = true;
        clearTimeout(this.vorgemerkt);
        clearTimeout(this.wetterfrist);
        this.nachsender.beende();
        this.anwesenheit.beende();
        this.hinweise.beende();
    }

    public kennung(hallo: Hallo): string {
        return hallo.app;
    }

    public async pruefeZugang(appId: string, zugang: string): Promise<Zugangspruefung> {
        return (await this.lageFuer(appId, zugang)).art;
    }

    public async angemeldet(v: Verbindung, hallo: Hallo): Promise<void> {
        if (!this.darfAnmelden(hallo.app, Date.now())) {
            v.sendeFehler('zuviel');
            v.schliesse(SCHLIESSCODE.zuviel, 'zu viele Anmeldungen');
            return;
        }
        // Noch einmal: Seit pruefeZugang kann das Objekt entfernt, beschädigt oder sein Zugang geändert worden sein.
        const lage = await this.lageFuer(hallo.app, hallo.zugang);
        if (lage.art === 'beschaedigt') {
            v.sendeFehler('intern');
            v.schliesse(SCHLIESSCODE.intern, 'Objekt beschädigt');
            return;
        }
        if (lage.art !== 'ok') {
            v.sendeFehler('zugang');
            v.schliesse(SCHLIESSCODE.zugang, 'zugang');
            return;
        }
        const daten = lage.daten;
        if (daten.geraet.android !== hallo.geraet.android || daten.geraet.appVersion !== hallo.geraet.appVersion) {
            daten.geraet = hallo.geraet;
            await this.o.ablage.aendere(hallo.app, { geraet: hallo.geraet });
        }
        await this.oeffne(v, hallo.app, daten, hallo.v);
    }

    public async kopplungAnnehmen(anfrage: Kopplungsanfrage, profil: string): Promise<string | undefined> {
        if (!this.o.kopplung.abschliessen(anfrage)) {
            return undefined;
        }
        return this.nimmAuf(anfrage.verbindung, anfrage.nachricht, profil);
    }

    // Der Code im Admin stimmte (Codekopplung.pruefe)
    public fernseherAnnehmen(anfrage: Fernsehkopplung, profil: string): Promise<string> {
        return this.nimmAuf(anfrage.verbindung, anfrage.nachricht, profil, 'fernseher');
    }

    private async nimmAuf(
        v: Verbindung,
        n: Pick<Koppeln, 'name' | 'geraet' | 'v'>,
        profil: string,
        art?: AppDaten['art'],
    ): Promise<string> {
        const appId = await this.freieAppId();
        const zugang = neuerZugang();
        const daten: AppDaten = {
            name: n.name,
            zugangHash: sha256(zugang).toString('hex'),
            profil,
            handydaten: { akku: false, anruf: false, benachrichtigung: false, zonen: false, standort: false },
            gekoppeltAm: Date.now(),
            geraet: n.geraet,
            zonenwahl: [],
            ...(art && { art }),
        };
        await this.o.ablage.lege(appId, daten);
        this.o.log.info(`App ${appId} gekoppelt`);
        if (v.offen) {
            v.sende({ t: 'gekoppelt', app: appId, zugang });
            await this.oeffne(v, appId, daten, n.v);
        }
        return appId;
    }

    // Sofort, nicht erst mit der Neuberechnung der Rechte: Der Zugang gilt ab jetzt nicht mehr.
    // zonen.aktiv false, wie anwesend: Von der App kommt sicher nichts mehr.
    public async entferne(appId: string): Promise<void> {
        await this.o.ablage.entferne(appId);
        this.hinweise.vergiss(appId);
        this.vorschlaege.delete(appId);
        this.handyeimer.delete(appId);
        this.anwesenheit.entferne(appId);
        const angemeldet = this.sitzungen.get(appId);
        if (angemeldet) {
            angemeldet.handy.schraenkeEin(() => false, 'entfernt');
            angemeldet.sitzung.verbindung.schliesse(SCHLIESSCODE.entfernt, 'entfernt');
        } else {
            await meldeZonenAus(this.o.ablage, appId, grundText('entfernt', this.o.katalog.sprache)).catch(
                (fehler: Error) => this.o.log.warn(`App ${appId}: Ende der Zonen nicht geschrieben: ${fehler.message}`),
            );
        }
        this.o.log.info(`App ${appId} entfernt`);
    }

    private async freieAppId(): Promise<string> {
        for (let versuch = 0; versuch < 5; versuch++) {
            const appId = neueAppId();
            // Auch eine beschädigte App belegt ihre ID: Sie ist noch gekoppelt.
            if ((await this.o.ablage.stand(appId)).art === 'fehlt') {
                return appId;
            }
        }
        throw new Error('keine freie App-ID gefunden');
    }

    private async oeffne(v: Verbindung, appId: string, daten: AppDaten, version: number): Promise<void> {
        if (!v.offen) {
            return;
        }
        const eingestellt = this.o.adressen();
        const eigene = v.herkunft.eigeneAdresse;
        const adressen = eingestellt.length > 0 || !eigene ? eingestellt : [eigene];
        if (adressen.length === 0) {
            this.o.log.error(
                `App ${appId} abgewiesen: keine Adresse des Adapters bekannt, bitte in den Einstellungen eintragen`,
            );
            v.sendeFehler('intern');
            v.schliesse(SCHLIESSCODE.intern, 'keine Adresse');
            return;
        }
        const fern = this.fernFuer(appId, daten, version);
        // Über den Vermittler nur mit Freigabe. Der Vermittler holt nur freigegebene Apps, doch seine Liste kann kurz
        // veraltet sein, und er gilt nicht als vertrauenswürdig.
        if (v.herkunft.weg === 'fern' && !fern) {
            this.o.log.info(`App ${appId}: Fernzugang nicht freigegeben, Verbindung über den Vermittler beendet`);
            v.schliesse(SCHLIESSCODE.fernAus, 'Fernzugang aus');
            return;
        }
        const rechte = rechteFuer(daten.profil, this.o.katalog);
        const wetter = this.wetterFuer(version);
        const darstellung = darstellungFuer(daten, version);
        const werte = new Werteversand({
            appId,
            verbindung: v,
            stelle: this.abostelle,
            quelle: this.o.zustaende,
            schreibe: (id, val, kommentar) => this.nachsender.schreibe(id, val, kommentar),
            rechte,
            log: this.o.log,
            teilBytes: (this.o.grenzen ?? GRENZEN).teilBytes,
            mitSeit: version >= ARTEN_SEIT,
        });
        const zonen = version >= ZONEN_SEIT ? zonenDerApp(daten, this.o.katalog.zonen()) : [];
        const handy = new Handyeingang({
            appId,
            verbindung: v,
            ablage: this.o.ablage,
            log: this.o.log,
            textLaenge: this.o.textLaenge,
            handydaten: daten.handydaten,
            version,
            zonen,
            zonenname: zone => this.o.katalog.zone(zone)?.name,
            sprache: () => this.o.katalog.sprache,
            vorschlag: v => this.vorschlaege.set(appId, { appId, ...v, bis: Date.now() + VORSCHLAG_MS }),
            eimer: this.eimerFuer(appId),
        });
        const bildeimer = new Eimer(BILDER_JE_SEKUNDE, BILDER_STOSS, Date.now());
        const sitzung = new Sitzung(appId, v, {
            pruefer: this.o.pruefer,
            log: this.o.log,
            behandler: {
                abo: m => werte.abo(m.ids as string[]),
                setze: m => werte.setze(m.n as number, m.id as string, m.val as Wert),
                bild: m => this.sendeBild(v, werte, bildeimer, m.n as number, m.karte as string),
                akku: m => handy.akku(m),
                anruf: m => handy.anruf(m),
                benachrichtigung: m => handy.benachrichtigung(m),
                auswahl: m => handy.auswahl(m),
                angezeigt: m => this.hinweise.angezeigt(appId, m.id as string),
                zone: m => handy.zone(m),
                zonenstand: m => handy.zonenstand(m),
                standort: m => handy.standort(m),
                vorschlag: m => handy.vorschlag(m),
                entwarnung: m => this.nimmEntwarnung(appId, m.seit as number),
                scharf: m => this.nimmScharf(appId, m.an as boolean),
            },
            grenzen: this.o.grenzen,
        });
        const alt = this.sitzungen.get(appId);
        this.sitzungen.set(appId, {
            sitzung,
            werte,
            handy,
            zugangHash: daten.zugangHash,
            anwesenheit: daten.art !== 'fernseher',
            version,
            fern,
            wetter,
            darstellung,
            alarm: false,
            handydaten: daten.handydaten,
        });
        if (alt) {
            this.o.log.info(`App ${appId}: neue Verbindung ersetzt die bisherige`);
            alt.sitzung.verbindung.schliesse(SCHLIESSCODE.ersetzt, 'ersetzt');
            // Die ersetzte Sitzung meldet keine Trennung mehr. Kommt die neue über den Vermittler, beginnt so der
            // Nachlauf; eine neue im Heimnetz beendet ihn gleich wieder.
            if (alt.anwesenheit) {
                this.anwesenheit.getrennt(appId, alt.sitzung.verbindung.herkunft.weg);
            }
        }
        v.beiTrennung(() => {
            this.getrennt(sitzung);
            werte.beende().catch((fehler: Error) => this.o.log.error(`Abo der App ${appId}: ${fehler.message}`));
        });
        // Ein Entfernen während der Anmeldung fand die Sitzung noch nicht; ab hier findet es sie, davor sieht es dieses Lesen.
        const nachher = zugangslage(await this.o.ablage.stand(appId), hash => hash === daten.zugangHash);
        if (nachher.art === 'beschaedigt') {
            this.o.log.info(`App ${appId}: Objekt während der Anmeldung beschädigt, Verbindung beendet`);
            v.schliesse(SCHLIESSCODE.intern, 'Objekt beschädigt');
            return;
        }
        if (nachher.art !== 'ok') {
            this.o.log.info(`App ${appId} während der Anmeldung entfernt, Verbindung beendet`);
            v.schliesse(SCHLIESSCODE.entfernt, 'entfernt');
            return;
        }
        v.sende({
            t: 'willkommen',
            v: version,
            adapter: this.o.adapterId,
            adressen,
            ...inhaltFuer(rechte.inhalt, version),
            handydaten: handydatenFuer(daten.handydaten, version),
            ...zonenFuer(daten, this.o.katalog.zonen(), version),
            ...(fern && { fern }),
            ...(wetter && { wetter }),
            ...(darstellung && { darstellung }),
        });
        // Erst der Plan, damit die Alarmkarte ihn gleich hat
        this.stelleGrundriss(appId, sitzung, daten.profil, true);
        this.stelleAlarm(appId, sitzung, daten.profil);
        this.o.log.info(`App ${appId} verbunden über ${v.herkunft.weg} von ${v.herkunft.adresse}`);
        await this.o.ablage.schreibe(appId, { online: true, weg: v.herkunft.weg });
        if (daten.art !== 'fernseher') {
            await this.anwesenheit.angemeldet(appId, v.herkunft.weg);
        }
        await this.hinweise.angemeldet(appId, v);
        if (version >= ZONEN_SEIT) {
            // Ausgeschaltet bleiben Wahl und Datenpunkte, gelöscht oder abgewählt verschwinden sie, auch wenn das geschah,
            // während die App nicht verbunden war
            const wahl = new Set(daten.zonenwahl ?? []);
            void handy.entferneUebrige(zone => wahl.has(zone) && this.o.katalog.gibtZone(zone));
        } else {
            // Etwa nach einer Rücksicherung einer älteren App: Sie meldet keine Zonen mehr
            void handy.zonenAus('veraltet');
        }
    }

    // Ohne daten, wenn es keines gibt; die App zeigt dann ein Symbol
    private async sendeBild(v: Verbindung, werte: Werteversand, eimer: Eimer, n: number, karte: string): Promise<void> {
        const datenpunkt = (): string | undefined =>
            werte.rechte.inhalt.karten.find(k => k.id === karte && k.typ === 'medien')?.teile.bild?.id;
        const dp = eimer.nimm(Date.now()) ? datenpunkt() : undefined;
        const adresse = dp && (await this.o.zustaende.lies([dp]))[dp]?.val;
        const bild = typeof adresse === 'string' ? await this.bilder.hole(adresse) : undefined;
        // Die Rechte können sich während des Ladens geändert haben
        await v.sendeUndWarte({ t: 'bild', n, ...(bild && datenpunkt() === dp ? { daten: bild } : {}) });
    }

    private eimerFuer(appId: string): Handyeimer {
        const da = this.handyeimer.get(appId);
        if (da) {
            return da;
        }
        const neu = neueHandyeimer();
        this.handyeimer.set(appId, neu);
        return neu;
    }

    // Gesammelt, weil eine Änderung selten allein kommt: Ein Adapter legt beim Start viele Objekte an.
    private vormerken(): void {
        if (this.beendet) {
            return;
        }
        this.vorgemerkt ??= setTimeout(() => {
            this.vorgemerkt = undefined;
            this.neuberechnung = this.neuberechnung
                .then(() => this.berechneNeu())
                .catch((fehler: Error) => this.o.log.error(`Neuberechnung der Rechte: ${fehler.message}`));
        }, this.o.neuberechnungMs ?? NEUBERECHNUNG_MS);
    }

    private async berechneNeu(): Promise<void> {
        const jeProfil = new Map<string, Rechtestand>();
        for (const [appId, angemeldet] of [...this.sitzungen]) {
            const stand = await this.o.ablage.stand(appId);
            if (this.beendet || this.sitzungen.get(appId) !== angemeldet) {
                continue;
            }
            const { sitzung, werte, handy } = angemeldet;
            const lage = zugangslage(stand, hash => hash === angemeldet.zugangHash);
            // Mit 1011 statt 4008 behält die App ihre Kopplung und meldet sich wieder an, sobald das Objekt heil ist.
            if (lage.art === 'beschaedigt') {
                this.o.log.info(`App ${appId}: Objekt beschädigt, Verbindung beendet, die App bleibt gekoppelt`);
                sitzung.verbindung.schliesse(SCHLIESSCODE.intern, 'Objekt beschädigt');
                continue;
            }
            if (lage.art !== 'ok') {
                this.o.log.info(`App ${appId} entfernt oder Zugang geändert, Verbindung beendet`);
                sitzung.verbindung.schliesse(SCHLIESSCODE.entfernt, 'entfernt');
                continue;
            }
            const daten = lage.daten;
            const planNeu = this.stelleGrundriss(appId, sitzung, daten.profil);
            if (planNeu || this.alarmFuer(daten.profil, angemeldet.version) !== angemeldet.alarm) {
                this.stelleAlarm(appId, sitzung, daten.profil);
            }
            const fern = this.fernFuer(appId, daten, angemeldet.version);
            if (sitzung.verbindung.herkunft.weg === 'fern' && !fern) {
                this.o.log.info(`App ${appId}: Fernzugang ausgeschaltet, Verbindung über den Vermittler beendet`);
                sitzung.verbindung.schliesse(SCHLIESSCODE.fernAus, 'Fernzugang aus');
                continue;
            }
            const rechte = jeProfil.get(daten.profil) ?? rechteFuer(daten.profil, this.o.katalog);
            jeProfil.set(daten.profil, rechte);
            // Verglichen wird, was die App bekäme: Eine neue Etage ändert für eine App vor Protokoll 5 nichts.
            const fuerApp = inhaltFuer(rechte.inhalt, angemeldet.version);
            const rechteNeu = !isDeepStrictEqual(fuerApp, inhaltFuer(werte.rechte.inhalt, angemeldet.version));
            const fernNeu = !isDeepStrictEqual(fern, angemeldet.fern);
            const wetter = this.wetterFuer(angemeldet.version);
            const darstellung = darstellungFuer(daten, angemeldet.version);
            const zonen = angemeldet.version >= ZONEN_SEIT ? zonenDerApp(daten, this.o.katalog.zonen()) : [];
            if (
                !rechteNeu &&
                !fernNeu &&
                isDeepStrictEqual(wetter, angemeldet.wetter) &&
                isDeepStrictEqual(darstellung, angemeldet.darstellung) &&
                isDeepStrictEqual(daten.handydaten, angemeldet.handydaten) &&
                isDeepStrictEqual(daten.handydaten, handy.handydaten) &&
                isDeepStrictEqual(zonen, handy.zonen)
            ) {
                continue;
            }
            if (rechteNeu) {
                werte
                    .neueRechte(rechte)
                    .catch((fehler: Error) => this.o.log.error(`Abo der App ${appId}: ${fehler.message}`));
            }
            handy.uebernimm(daten.handydaten);
            angemeldet.handydaten = daten.handydaten;
            // Ausgeschaltet behält die App ihre Wahl und die Datenpunkte bleiben; entzogen oder gelöscht verschwinden sie.
            // Eine gerade unbrauchbare Zone fehlt auf dem Handy, ihr Datenpunkt bleibt.
            const gewaehlt = new Set(daten.zonenwahl ?? []);
            const entzogen = handy.zonen.map(z => z.id).filter(id => !gewaehlt.has(id) || !this.o.katalog.gibtZone(id));
            handy.zonen = zonen;
            void handy.entferneZonen(entzogen);
            angemeldet.fern = fern;
            angemeldet.wetter = wetter;
            angemeldet.darstellung = darstellung;
            sitzung.verbindung.sende({
                t: 'rechte',
                ...fuerApp,
                handydaten: handydatenFuer(daten.handydaten, angemeldet.version),
                ...zonenFuer(daten, this.o.katalog.zonen(), angemeldet.version),
                ...(fern && { fern }),
                ...(wetter && { wetter }),
                ...(darstellung && { darstellung }),
            });
            this.o.log.debug(`App ${appId}: neue Rechte, ${rechte.inhalt.karten.length} Karten`);
        }
    }

    // Eimer je App: anmeldungenStoss sofort, danach eine je anmeldungAbstandMs
    private darfAnmelden(appId: string, jetzt: number): boolean {
        const g = this.o.grenzen ?? GRENZEN;
        const alt = this.anmeldungen.get(appId);
        const marken = alt
            ? Math.min(g.anmeldungenStoss, alt.marken + (jetzt - alt.zeit) / g.anmeldungAbstandMs)
            : g.anmeldungenStoss;
        if (marken < 1) {
            this.anmeldungen.set(appId, { marken, zeit: jetzt, gemeldet: true });
            if (!alt?.gemeldet) {
                this.o.log.warn(`App ${appId} meldet sich zu oft an, vorerst abgewiesen`);
            }
            return false;
        }
        this.anmeldungen.set(appId, { marken: marken - 1, zeit: jetzt, gemeldet: false });
        return true;
    }

    private async lageFuer(appId: string, zugang: string): Promise<Zugangslage> {
        return zugangslage(await this.o.ablage.stand(appId), hash => passtZuHash(zugang, Buffer.from(hash, 'hex')));
    }

    private fernFuer(appId: string, daten: AppDaten, version: number): Ferndaten | undefined {
        const zugang = this.o.fernzugang?.();
        if (version < FERN_SEIT || !zugang || daten.fern !== true) {
            return undefined;
        }
        const grenzen = this.o.grenzen ?? GRENZEN;
        return {
            adresse: zugang.adresse,
            schluessel: appSchluessel(zugang.geheimnis, appId, daten.zugangHash),
            pingS: grenzen.fernPingMs / 1000,
            totS: grenzen.fernTotMs / 1000,
        };
    }

    private wetterFuer(version: number): Wetter | undefined {
        return version >= WETTER_SEIT ? this.wetter : undefined;
    }

    private neuerAlarm(o: Alarmeinstellung & { ablage: Alarmablage }): Alarm {
        const profile = (Array.isArray(o.profile) ? o.profile : []).filter(p => typeof p === 'string');
        return new Alarm({
            melder: liesMelder(o.melder, this.o.log),
            profile: new Set(profile),
            ablage: o.ablage,
            quelle: this.o.zustaende,
            stelle: this.abostelle,
            log: this.o.log,
            melde: stand => {
                for (const a of this.sitzungen.values()) {
                    if (a.alarm) {
                        this.sendeAlarm(a, stand);
                    }
                }
            },
        });
    }

    private alarmFuer(profil: string, version: number): boolean {
        return version >= ALARM_SEIT && this.alarm?.darf(profil) === true;
    }

    // Jede App ab Protokoll 13 hört nach der Anmeldung, wie es steht, sonst bliebe eine Karte von vorher stehen
    private stelleAlarm(appId: string, sitzung: Sitzung, profil: string): void {
        const a = this.sitzungen.get(appId);
        if (a?.sitzung === sitzung && a.version >= ALARM_SEIT) {
            a.alarm = this.alarmFuer(profil, a.version);
            this.sendeAlarm(a, a.alarm ? this.alarm?.stand : undefined);
            this.sendeScharf(a);
        }
    }

    private neuesScharf(ablage: Scharfablage): Scharf {
        return new Scharf({
            ablage,
            log: this.o.log,
            melde: () => {
                for (const a of this.sitzungen.values()) {
                    if (a.alarm) {
                        this.sendeScharf(a);
                    }
                }
            },
        });
    }

    // Ohne an zeigt die App nichts davon
    private sendeScharf(a: Angemeldet): void {
        if (a.version >= SCHARF_SEIT) {
            a.sitzung.verbindung.sende({ t: 'scharf', ...(a.alarm && this.scharf?.nachricht()) });
        }
    }

    private nimmScharf(appId: string, an: boolean): void {
        const a = this.sitzungen.get(appId);
        if (!a?.alarm || !this.scharf) {
            a?.sitzung.verbindung.sendeFehler('rechte');
            return;
        }
        this.scharf.setze(an, `App ${appId}`, true);
    }

    private sendeAlarm(a: Angemeldet, stand: Alarmstand | undefined): void {
        const v = a.sitzung.verbindung;
        if (!stand) {
            v.sende({ t: 'alarm' });
            return;
        }
        const { verlauf, ...rest } = stand;
        if (a.version < GRUNDRISS_SEIT) {
            v.sende({ t: 'alarm', ...rest });
            return;
        }
        const g = a.plan && this.grundriss;
        const stellen = g ? rest.stellen.map(s => ({ ...s, ...platz(g, s.name, this.o.katalog) })) : rest.stellen;
        v.sende({ t: 'alarm', seit: rest.seit, stellen, verlauf });
    }

    // true: Die App hat einen neuen bekommen oder keinen mehr
    private stelleGrundriss(appId: string, sitzung: Sitzung, profil: string, immer = false): boolean {
        const a = this.sitzungen.get(appId);
        if (a?.sitzung !== sitzung || a.version < GRUNDRISS_SEIT) {
            return false;
        }
        const plan = planFuer(this.grundriss, profil, this.o.katalog);
        if (!immer && isDeepStrictEqual(plan, a.plan)) {
            return false;
        }
        a.plan = plan;
        sitzung.verbindung.sende({ t: 'grundriss', ...(plan && { plan }) });
        return true;
    }

    private nimmEntwarnung(appId: string, seit: number): void {
        const a = this.sitzungen.get(appId);
        if (!a?.alarm) {
            a?.sitzung.verbindung.sendeFehler('rechte');
            return;
        }
        this.alarm?.entwarnung(seit, `App ${appId}`);
    }

    // Bleibt neues Wetter aus, verschwindet das alte nach seiner Frist
    private nimmWetter(state: ioBroker.State | null | undefined): void {
        if (this.beendet) {
            return;
        }
        clearTimeout(this.wetterfrist);
        const jetzt = Date.now();
        const neu = liesWetter(state, jetzt);
        if (neu) {
            this.wetterfrist = setTimeout(() => this.nimmWetter(null), neu.bis - jetzt);
        }
        if (!isDeepStrictEqual(neu?.wetter, this.wetter)) {
            this.wetter = neu?.wetter;
            this.vormerken();
        }
    }

    private getrennt(sitzung: Sitzung): void {
        const angemeldet = this.sitzungen.get(sitzung.appId);
        if (angemeldet?.sitzung !== sitzung) {
            return;
        }
        this.sitzungen.delete(sitzung.appId);
        this.o.log.info(`App ${sitzung.appId} getrennt`);
        this.o.ablage
            .schreibe(sitzung.appId, { online: false, weg: '', zuletzt: Date.now() })
            .catch((fehler: Error) => this.o.log.error(`Status der App ${sitzung.appId}: ${fehler.message}`));
        if (angemeldet.anwesenheit) {
            this.anwesenheit.getrennt(sitzung.appId, sitzung.verbindung.herkunft.weg);
        }
    }
}
