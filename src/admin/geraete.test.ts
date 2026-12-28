import { createHash, randomBytes } from 'node:crypto';
import type { AdapterInstance } from '@iobroker/adapter-core';
import type { ActionContext, BackEndCommandJsonFormOptions, JsonFormData, JsonFormSchema } from '@iobroker/dm-utils';
import { expect } from 'chai';
import { Gegenstelle } from '../../werkzeuge/gegenstelle';
import { NAMESPACE, Speicherablage, Speicherquelle } from '../../test/speicher';
import { type Server, starteServer } from '../app/server';
import { GRENZEN, type Protokoll } from '../basis/grenzen';
import { SCHLIESSCODE } from '../basis/kern';
import { CODE_KONTEXT } from '../app/anmeldetypen';
import { qrInhalt } from '../app/kopplungslink';
import { kopplungscode } from '../basis/codekopplung';
import { neueAdapterId } from '../basis/kodierung';
import { erzeugeIdentitaet, fingerabdruck } from '../basis/zertifikat';
import { type Betrieb, Geraete, Verwaltung } from './geraete';
import { Fernsehseite } from './fernsehseite';
import { Kopplungsseite, type Kopplungsstand } from './kopplungsseite';
import { qrPfad } from './qr';

const adapterId = neueAdapterId();
const identitaet = erzeugeIdentitaet('myzel-app', adapterId);
const fp = fingerabdruck(identitaet.zertifikat);
const geraet = { android: '15', appVersion: '1.0.0' };
const pause = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
const de = (t: ioBroker.StringOrTranslated | undefined): string => (typeof t === 'string' ? t : (t?.de ?? ''));

async function bis(bedingung: () => boolean, ms = 2000): Promise<void> {
    const ende = Date.now() + ms;
    while (!bedingung()) {
        if (Date.now() > ende) {
            throw new Error('Bedingung nicht erfüllt');
        }
        await pause(10);
    }
}

// Der Admin als Folge vorbereiteter Antworten: Formulardaten, undefined für Abbrechen, true oder false für Ja und
// Nein, oder eine Funktion, die zum Zeitpunkt der Frage etwas tut und dann antwortet
class Dialog implements ActionContext {
    public readonly verlauf: string[] = [];
    public readonly formulare: { schema: JsonFormSchema; optionen?: BackEndCommandJsonFormOptions }[] = [];

    public constructor(private readonly antworten: unknown[] = []) {}

    public showMessage(text: ioBroker.StringOrTranslated): Promise<void> {
        this.verlauf.push(`meldung ${de(text)}`);
        return Promise.resolve();
    }

    public showConfirmation(text: ioBroker.StringOrTranslated): Promise<boolean> {
        this.verlauf.push(`frage ${de(text)}`);
        return this.naechste() as Promise<boolean>;
    }

    public showForm(
        schema: JsonFormSchema,
        optionen?: BackEndCommandJsonFormOptions,
    ): Promise<JsonFormData | undefined> {
        this.verlauf.push(`formular ${de(optionen?.title)}`);
        this.formulare.push({ schema, optionen });
        return this.naechste() as Promise<JsonFormData | undefined>;
    }

    public openProgress(title: ioBroker.StringOrTranslated): ReturnType<ActionContext['openProgress']> {
        this.verlauf.push(`fortschritt ${de(title)}`);
        return Promise.resolve({
            update: () => Promise.resolve(),
            close: () => {
                this.verlauf.push('fortschritt zu');
                return Promise.resolve();
            },
        });
    }

    private async naechste(): Promise<unknown> {
        if (this.antworten.length === 0) {
            throw new Error('keine Antwort vorbereitet');
        }
        const antwort = this.antworten.shift();
        return typeof antwort === 'function' ? await (antwort as () => unknown)() : antwort;
    }
}

interface Umgebung {
    server: Server;
    port: number;
    quelle: Speicherquelle;
    ablage: Speicherablage;
    verwaltung: Verwaltung;
    seite: Kopplungsseite;
    fernsehseite: Fernsehseite;
    geheimnisse: string[];
    log: string[];
    adressen: string[];
    laeuft: boolean;
    adminOffen: string[];
}

describe('Gerätemanager', function () {
    this.timeout(10_000);
    let u: Umgebung;

    async function starte(neuberechnungMs = 20, einmalMs = GRENZEN.einmalMs): Promise<void> {
        await u?.server.beende();
        const log: string[] = [];
        const protokoll: Protokoll = {
            debug: t => log.push(`debug ${t}`),
            info: t => log.push(`info ${t}`),
            warn: t => log.push(`warn ${t}`),
            error: t => log.push(`error ${t}`),
        };
        const quelle = new Speicherquelle(protokoll)
            .objekt_('system.config', { type: 'config', common: { language: 'de' } })
            .datenpunkt('zigbee.0.lampe.state', { type: 'boolean', name: { de: 'Lampe', en: 'Lamp' } }, false)
            .datenpunkt('zigbee.0.lampe.farbe', { type: 'string' }, 'rot')
            .datenpunkt('zigbee.0.sensor.temperatur', { type: 'number', write: false, unit: '°C' }, 21.5)
            .raum('wohnzimmer', { de: 'Wohnzimmer', en: 'Living room' }, [])
            .karte('lampe', {
                name: 'Lampe',
                typ: 'lampe',
                raum: 'enum.rooms.wohnzimmer',
                teile: { schalten: 'zigbee.0.lampe.state', farbe: 'zigbee.0.lampe.farbe' },
            })
            .karte('fuehler', {
                name: 'Fühler',
                typ: 'messwert',
                raum: 'enum.rooms.wohnzimmer',
                teile: { wert1: 'zigbee.0.sensor.temperatur' },
            })
            .profil('familie', {
                name: 'Familie',
                raeume: [{ enum: 'enum.rooms.wohnzimmer', recht: 'schreiben' }],
                karten: [],
                gesperrt: [],
            });
        const ablage = new Speicherablage(quelle);
        let bereit!: () => void;
        const laeuft = new Promise<void>(r => (bereit = r));
        const server = await starteServer({
            adapterId,
            namespace: NAMESPACE,
            identitaet,
            ablage,
            port: 0,
            adressen: () => u.adressen,
            katalog: quelle.katalog,
            zustaende: quelle,
            log: protokoll,
            zustand: l => l && bereit(),
            nachlaufMs: 1000,
            textLaenge: 100,
            hinweisFristMs: 60_000,
            neuberechnungMs,
            grenzen: { ...GRENZEN, einmalMs },
        });
        await laeuft;
        // Das Geheimnis steckt nur im Bild; der Test liest es, wo es entsteht.
        const geheimnisse: string[] = [];
        const beginne = server.kopplung.starte.bind(server.kopplung);
        server.kopplung.starte = () => {
            const k = beginne();
            geheimnisse.push(k.geheimnis);
            return k;
        };
        const betrieb: Betrieb = {
            adapterId,
            fingerabdruck: fp,
            adressen: () => u.adressen,
            kopplung: server.kopplung,
            codekopplung: server.codekopplung,
            dienst: server.dienst,
            katalog: quelle.katalog,
            ablage,
            adminOhneAnmeldung: () => Promise.resolve(u.adminOffen),
        };
        const seite = new Kopplungsseite({ namespace: NAMESPACE });
        const fernsehseite = new Fernsehseite({ namespace: NAMESPACE });
        const verwaltung = new Verwaltung({
            namespace: NAMESPACE,
            log: protokoll,
            betrieb: () => (u.laeuft ? betrieb : undefined),
            kopplungsseite: seite,
            fernsehseite,
        });
        u = {
            server,
            port: server.heimnetz.port!,
            quelle,
            ablage,
            verwaltung,
            seite,
            fernsehseite,
            geheimnisse,
            log,
            adressen: ['192.168.1.5:8095', '[fd00::5]:8095'],
            laeuft: true,
            adminOffen: [],
        };
    }

    // Der Dialog bleibt offen, bis ihn jemand schließt; dazwischen spricht die Seite darin mit der Instanz.
    class Fenster {
        public readonly dialog: Dialog;
        public readonly ergebnis: Promise<unknown>;
        public schliesse!: () => void;

        public constructor() {
            const zu = new Promise<undefined>(r => (this.schliesse = () => r(undefined)));
            this.dialog = new Dialog([() => zu]);
            this.ergebnis = u.verwaltung.koppeln(this.dialog);
        }

        public async offen(): Promise<this> {
            await bis(() => this.dialog.formulare.length > 0);
            return this;
        }

        public get vorgang(): string {
            const { url } = this.dialog.formulare[0].schema.items.seite as { url: string };
            return new URL(url, 'http://admin').searchParams.get('vorgang')!;
        }

        public frage(befehl = 'kopplungsstand', mehr: object = {}): Promise<any> {
            return u.seite.beantworte(befehl, { vorgang: this.vorgang, ...mehr });
        }

        public async bisArt(art: Kopplungsstand['art']): Promise<any> {
            const ende = Date.now() + 2000;
            for (;;) {
                const stand = await this.frage();
                if (stand.art === art) {
                    return stand;
                }
                if (Date.now() > ende) {
                    throw new Error(`${art} erwartet, ${stand.art} bekommen`);
                }
                await pause(10);
            }
        }
    }

    async function scanne(geheimnis = u.geheimnisse.at(-1)): Promise<Gegenstelle> {
        const g = await Gegenstelle.verbinde(u.port, fp);
        g.sende({ t: 'koppeln', v: 3, geheimnis, name: 'Tablet Flur', geraet });
        return g;
    }

    async function bisZurFrage(): Promise<{ f: Fenster; g: Gegenstelle; stand: any }> {
        const f = await new Fenster().offen();
        const g = await scanne();
        return { f, g, stand: await f.bisArt('anfrage') };
    }

    async function gekoppelt(profil = 'familie'): Promise<{ g: Gegenstelle; appId: string; zugang: string }> {
        const { f, g, stand } = await bisZurFrage();
        await f.frage('kopplungsantwort', { nummer: stand.nummer, ja: true, profil });
        f.schliesse();
        expect(await f.ergebnis).to.deep.equal({ refresh: true });
        const nachricht = await g.naechste();
        await g.naechste();
        return { g, appId: nachricht.app, zugang: nachricht.zugang };
    }

    beforeEach(() => starte());
    after(() => u?.server.beende());

    describe('Fernseher koppeln', () => {
        let schliesse: () => void;
        let ergebnis: Promise<unknown>;
        let vorgang: string;

        async function oeffne(): Promise<Dialog> {
            const zu = new Promise<undefined>(r => (schliesse = () => r(undefined)));
            const dialog = new Dialog([() => zu]);
            ergebnis = u.verwaltung.fernseherKoppeln(dialog);
            await bis(() => dialog.formulare.length > 0);
            const { url } = dialog.formulare[0].schema.items.seite as { url: string };
            expect(url).to.match(/fernseher\.html\?instanz=/);
            vorgang = new URL(url, 'http://admin').searchParams.get('vorgang')!;
            return dialog;
        }

        const frage = (befehl = 'fernsehstand', mehr: object = {}): Promise<any> =>
            u.fernsehseite.beantworte(befehl, { vorgang, ...mehr });

        // Was der Fernseher tut; gesehen ist der Fingerabdruck aus seinem Handschlag
        async function melde(gesehen = fp, aufgedeckt?: Buffer): Promise<{ g: Gegenstelle; code: string }> {
            const g = await Gegenstelle.verbinde(u.port, fp);
            const zahl = randomBytes(16);
            const zusage = createHash('sha256').update(zahl).digest('base64url');
            g.sende({ t: 'anfrage', v: 12, art: 'fernseher', zusage, name: 'Fernseher Test', geraet });
            const antwort = await g.naechste();
            if (antwort.t !== 'kopplung') {
                return { g, code: antwort.code };
            }
            expect(antwort.adapter).to.equal(adapterId);
            g.sende({ t: 'aufdecken', n: (aufgedeckt ?? zahl).toString('base64url') });
            const roh = (s: string): Buffer => Buffer.from(s, 'base64url');
            return { g, code: kopplungscode(CODE_KONTEXT, roh(gesehen), roh(antwort.n), zahl, adapterId) };
        }

        const wartet = async (anzahl = 1): Promise<void> => {
            await bis(() => u.server.codekopplung.wartende().length === anzahl);
        };

        it('koppelt mit dem Code vom Fernseher und dem gewählten Profil', async () => {
            await oeffne();
            const leer = await frage();
            expect(leer).to.include({ art: 'offen', voll: false });
            expect(leer.wartende).to.deep.equal([]);
            expect(leer.adressen).to.deep.equal(u.adressen);
            const { g, code } = await melde();
            await wartet();
            expect((await frage()).wartende).to.deep.equal([{ name: 'Fernseher Test', adresse: '127.0.0.1' }]);
            const stand = await frage('fernsehcode', {
                code: `${code.slice(0, 3)} ${code.slice(3)}`,
                profil: 'familie',
            });
            expect(stand).to.include({ art: 'gekoppelt', name: 'Fernseher Test', profil: 'Familie' });
            const gekoppelt = await g.naechste();
            expect(gekoppelt.t).to.equal('gekoppelt');
            const willkommen = await g.naechste();
            expect(willkommen).to.include({ t: 'willkommen', v: 12, profil: 'Familie' });
            const vorgabe = { thema: 'mitternacht', helligkeit: 'dunkel' };
            expect(willkommen.darstellung).to.deep.equal(vorgabe);
            schliesse();
            expect(await ergebnis).to.deep.equal({ refresh: true });

            // Die Darstellung gilt sofort; Unbekanntes wird zur Voreinstellung
            const dialog = new Dialog([{ thema: 'neon', helligkeit: 'auto' }]);
            await u.verwaltung.darstellung(gekoppelt.app, dialog);
            const themen = dialog.formulare[0].schema.items.thema as { options: { value: string }[] };
            expect(themen.options.map(o => o.value)).to.deep.equal(['mitternacht', 'kupfer', 'neon', 'spektrum']);
            const neu = { thema: 'neon', helligkeit: 'auto' };
            expect(await g.naechste()).to.deep.include({ t: 'rechte', darstellung: neu });
            await u.verwaltung.darstellung(gekoppelt.app, new Dialog([undefined]));
            expect(u.ablage.apps.get(gekoppelt.app)?.darstellung, 'abgebrochen').to.deep.equal(neu);
            await u.verwaltung.darstellung(gekoppelt.app, new Dialog([{ thema: 'x', helligkeit: 'y' }]));
            expect(await g.naechste()).to.deep.include({ t: 'rechte', darstellung: vorgabe });

            const [eintrag] = await u.verwaltung.geraete();
            expect(eintrag.actions?.map(a => a.id)).to.deep.equal(['profil', 'darstellung', 'entfernen']);
            // Weder jetzt noch nach dem Ende der Verbindung sagt er etwas über die Anwesenheit
            await bis(() => u.ablage.werte_.get(gekoppelt.app)?.online === true);
            g.beende();
            await bis(() => u.ablage.werte_.get(gekoppelt.app)?.online === false);
            await pause(200);
            expect(u.ablage.werte_.get(gekoppelt.app)).to.not.have.property('anwesend');
        });

        it('sitzt ein fremdes Gerät dazwischen, passt der Code des Fernsehers nicht', async () => {
            await oeffne();
            const fremd = fingerabdruck(erzeugeIdentitaet('myzel-app', adapterId).zertifikat);
            const { g, code } = await melde(fremd);
            await wartet();
            expect(await frage('fernsehcode', { code, profil: '' })).to.include({ art: 'offen', falsch: true });
            expect(await u.ablage.alle()).to.deep.equal([]);
            schliesse();
            expect(await ergebnis).to.deep.equal({ refresh: false });
            expect((await g.naechste()).code).to.equal('abgelaufen');
            expect((await g.schluss).code).to.equal(SCHLIESSCODE.abgelaufen);
        });

        it('eine andere Zahl als zugesagt wird abgewiesen', async () => {
            await oeffne();
            const { g } = await melde(fp, randomBytes(16));
            expect((await g.naechste()).code).to.equal('ungueltig');
            expect((await g.schluss).code).to.equal(SCHLIESSCODE.ungueltig);
            expect((await frage()).wartende).to.deep.equal([]);
            schliesse();
        });

        it('ohne offenes Fenster gibt es nur die Auskunft aus, auch oft hintereinander ohne Sperre', async () => {
            for (let i = 0; i < GRENZEN.fehlversuche + 2; i++) {
                const { g, code } = await melde();
                expect(code).to.equal('aus');
                expect((await g.schluss).code).to.equal(SCHLIESSCODE.abgelehnt);
            }
        });

        it('nimmt je Fenster nur drei Anfragen an, auch abgebrochene zählen', async () => {
            await oeffne();
            for (let i = 0; i < GRENZEN.codeAnfragen; i++) {
                const { g } = await melde();
                await wartet();
                g.beende();
                await wartet(0);
            }
            expect((await frage()).voll).to.equal(true);
            expect((await melde()).code).to.equal('zuviel');
            expect(await frage('fernsehNeu')).to.include({ art: 'offen', voll: false });
            const { code } = await melde();
            await wartet();
            expect((await frage('fernsehcode', { code, profil: 'gibtsnicht' })).art).to.equal('gekoppelt');
            schliesse();
        });

        it('läuft mit der Frist ab und kennt danach keinen fremden Vorgang', async () => {
            await starte(20, 60);
            await oeffne();
            await bis(() => !u.server.codekopplung.offen);
            expect((await frage()).art).to.equal('abgelaufen');
            schliesse();
            await ergebnis;
            expect(await frage()).to.deep.equal({ fehler: 'weg' });
        });
    });

    describe('App koppeln', () => {
        it('der Code steht, bis sich ein Handy meldet, dann folgt von selbst die Rückfrage', async () => {
            const f = await new Fenster().offen();
            const formular = f.dialog.formulare[0];
            expect(Object.keys(formular.schema.items)).to.deep.equal(['seite']);
            const { url } = formular.schema.items.seite as { url: string };
            expect(url).to.match(/^\/adapter\/[\w-]+\/koppeln\.html\?instanz=/);
            expect(url, 'kein Geheimnis in der Adresse').to.not.contain(u.geheimnisse[0]);
            expect(formular.optionen?.buttons, 'nur Schließen, kein Weiter').to.have.length(1);

            const code = await f.frage();
            expect(code).to.include({ art: 'code', nummer: 1, sprache: 'de' });
            const link = qrInhalt({ adapterId, fingerabdruck: fp, geheimnis: u.geheimnisse[0], adressen: u.adressen });
            expect(code.qr).to.deep.equal(qrPfad(link));
            const spaeter = await f.frage('kopplungsstand', { code: 1 });
            expect(spaeter.art).to.equal('code');
            expect(spaeter, 'der Code geht nur einmal hinaus').to.not.have.property('qr');

            const g = await scanne();
            const stand = await f.bisArt('anfrage');
            expect(stand).to.deep.include({
                name: 'Tablet Flur',
                adresse: '127.0.0.1',
                android: '15',
                appVersion: '1.0.0',
                profile: [{ id: 'familie', name: 'Familie', karten: 2, bedienbar: 1 }],
            });
            expect(u.ablage.apps.size, 'nichts ohne Ja').to.equal(0);

            const ende = await f.frage('kopplungsantwort', { nummer: stand.nummer, ja: true, profil: 'familie' });
            expect(ende).to.include({ art: 'gekoppelt', name: 'Tablet Flur', profil: 'Familie' });
            const nachricht = await g.naechste();
            expect(nachricht.t).to.equal('gekoppelt');
            expect((await g.naechste()).karten).to.have.length(2);
            expect(u.ablage.apps.get(nachricht.app)?.profil).to.equal('familie');
            f.schliesse();
            expect(await f.ergebnis).to.deep.equal({ refresh: true });
            expect(f.dialog.verlauf).to.deep.equal(['formular App koppeln']);
            g.schliesse();
        });

        it('warnt über dem QR-Code, wenn ein Admin ohne Anmeldung läuft', async () => {
            u.adminOffen = ['admin.0', 'admin.1'];
            const f = await new Fenster().offen();
            const { items } = f.dialog.formulare[0].schema;
            expect(Object.keys(items)).to.deep.equal(['offen', 'seite']);
            expect((items.offen as { text: ioBroker.Translated }).text.de).to.equal(
                'Achtung: admin.0, admin.1 läuft ohne Anmeldung. Wer den Admin erreicht, kann Apps koppeln sowie Karten und Profile ändern.',
            );
            f.schliesse();
            await f.ergebnis;
        });

        it('kodiert die Werte im QR-Code für eine URL', () => {
            const qr = qrInhalt({
                adapterId,
                fingerabdruck: fp,
                geheimnis: 'A'.repeat(22),
                adressen: ['[fd00::5]:8095'],
            });
            expect(qr).to.contain('&h=%5Bfd00%3A%3A5%5D%3A8095');
            expect(new URL(qr).searchParams.get('h')).to.equal('[fd00::5]:8095');
        });

        it('ein Profil, das es nicht gibt, wird zu keinem Profil', async () => {
            const { f, g, stand } = await bisZurFrage();
            const ende = await f.frage('kopplungsantwort', { nummer: stand.nummer, ja: true, profil: 'gibtsnicht' });
            expect(ende).to.include({ art: 'gekoppelt', profil: '' });
            const appId = (await g.naechste()).app;
            expect((await g.naechste()).karten).to.deep.equal([]);
            expect(u.ablage.apps.get(appId)?.profil).to.equal('');
            f.schliesse();
            await f.ergebnis;
            g.schliesse();
        });

        it('Ablehnen: die App bekommt abgelehnt und 4005, nichts wird angelegt', async () => {
            const { f, g, stand } = await bisZurFrage();
            expect((await f.frage('kopplungsantwort', { nummer: stand.nummer, ja: false })).art).to.equal('abgelehnt');
            expect(await g.naechste()).to.include({ t: 'fehler', code: 'abgelehnt' });
            expect((await g.geschlossen()).code).to.equal(SCHLIESSCODE.abgelehnt);
            f.schliesse();
            expect(await f.ergebnis).to.deep.equal({ refresh: false });
            expect(u.ablage.apps.size).to.equal(0);
        });

        it('nur ein echtes Ja koppelt, und nur für die Anfrage, die auf der Seite steht', async () => {
            const { f, g, stand } = await bisZurFrage();
            await f.frage('kopplungsantwort', { nummer: stand.nummer + 1, ja: true, profil: 'familie' });
            expect((await f.frage()).art).to.equal('anfrage');
            await f.frage('kopplungsantwort', { nummer: stand.nummer, ja: 'true' });
            expect((await f.frage()).art).to.equal('abgelehnt');
            expect(u.ablage.apps.size).to.equal(0);
            g.schliesse();
            f.schliesse();
            await f.ergebnis;
        });

        it('zwei Ja zugleich legen eine App an und enden als gekoppelt', async () => {
            const { f, g, stand } = await bisZurFrage();
            const ja = { nummer: stand.nummer, ja: true, profil: 'familie' };
            await Promise.all([f.frage('kopplungsantwort', ja), f.frage('kopplungsantwort', ja)]);
            expect((await f.frage()).art).to.equal('gekoppelt');
            expect(u.ablage.apps.size).to.equal(1);
            g.schliesse();
            f.schliesse();
            await f.ergebnis;
        });

        it('Schließen am QR-Code macht den Schlüssel ungültig', async () => {
            const f = await new Fenster().offen();
            f.schliesse();
            expect(await f.ergebnis).to.deep.equal({ refresh: false });
            expect(await (await scanne()).naechste()).to.include({ t: 'fehler', code: 'zugang' });
            expect(await f.frage()).to.deep.equal({ fehler: 'weg' });
        });

        it('Schließen an der Rückfrage lehnt die App ab', async () => {
            const { f, g } = await bisZurFrage();
            f.schliesse();
            expect(await f.ergebnis).to.deep.equal({ refresh: false });
            expect(await g.naechste()).to.include({ t: 'fehler', code: 'abgelehnt' });
            expect(u.ablage.apps.size).to.equal(0);
        });

        it('läuft der Code ab, sagt die Seite das; ein neuer gilt, der alte nicht mehr', async () => {
            await starte(20, 150);
            const f = await new Fenster().offen();
            await f.bisArt('abgelaufen');
            const neu = await f.frage('kopplungNeu', { code: 1 });
            expect(neu).to.include({ art: 'code', nummer: 2 });
            expect(neu.qr.pfad).to.be.a('string');
            // Ein zweiter Klick ersetzt den stehenden Code nicht.
            expect(await f.frage('kopplungNeu', { code: 2 })).to.include({ art: 'code', nummer: 2 });
            expect(await (await scanne(u.geheimnisse[0])).naechste()).to.include({ t: 'fehler', code: 'zugang' });
            const g = await scanne();
            await f.bisArt('anfrage');
            // Entscheidet niemand, endet auch die Anfrage mit dem Code.
            await f.bisArt('abgelaufen');
            expect(await g.naechste()).to.include({ t: 'fehler', code: 'abgelaufen' });
            f.schliesse();
            await f.ergebnis;
        });

        it('trennt sich die App vor dem Ja, wird nichts gekoppelt', async () => {
            const { f, g, stand } = await bisZurFrage();
            g.schliesse();
            await g.geschlossen();
            await f.bisArt('getrennt');
            await f.frage('kopplungsantwort', { nummer: stand.nummer, ja: true, profil: 'familie' });
            expect((await f.frage()).art).to.equal('getrennt');
            expect(u.ablage.apps.size).to.equal(0);
            f.schliesse();
            await f.ergebnis;
        });

        it('ein zweites Fenster übernimmt; das erste kann ihm nichts mehr wegnehmen', async () => {
            const erstes = await new Fenster().offen();
            const zweites = await new Fenster().offen();
            expect(await erstes.frage()).to.deep.equal({ fehler: 'weg' });
            erstes.schliesse();
            await erstes.ergebnis;
            const g = await scanne();
            await zweites.bisArt('anfrage');
            zweites.schliesse();
            await zweites.ergebnis;
            g.schliesse();
        });

        it('ohne bekannte Adresse kein QR-Code, sondern eine Meldung', async () => {
            u.adressen = [];
            const dialog = new Dialog();
            await u.verwaltung.koppeln(dialog);
            expect(dialog.verlauf).to.deep.equal([
                'meldung Keine Adresse des Adapters bekannt. Bitte in den Einstellungen eintragen.',
            ]);
        });

        it('läuft der Server nicht, sagt der Admin das', async () => {
            u.laeuft = false;
            const dialog = new Dialog();
            await u.verwaltung.koppeln(dialog);
            expect(dialog.verlauf).to.deep.equal(['meldung Der Adapter läuft nicht. Die Ursache steht im Log.']);
            expect(await u.verwaltung.geraete()).to.deep.equal([]);
        });
    });

    describe('je App', () => {
        it('Profil wählen wirkt sofort und schreibt den Datenpunkt profil', async () => {
            const { g, appId } = await gekoppelt();
            await u.verwaltung.profilWaehlen(appId, new Dialog([{ profil: '' }]));
            expect(u.ablage.apps.get(appId)?.profil).to.equal('');
            expect(u.ablage.werte_.get(appId)?.profil).to.equal('');
            expect(await g.naechste()).to.deep.include({ t: 'rechte', karten: [] });
            await u.verwaltung.profilWaehlen(appId, new Dialog([{ profil: 'gibtsnicht' }]));
            expect(u.ablage.apps.get(appId)?.profil).to.equal('');
            g.schliesse();
        });

        it('Handydaten: nur echtes true schaltet ein, die App bekommt die neuen Schalter', async () => {
            const { g, appId } = await gekoppelt();
            const dialog = new Dialog([{ akku: true, anruf: 'true', benachrichtigung: 1 }]);
            expect(await u.verwaltung.handydaten(appId, dialog)).to.deep.equal({ refresh: 'devices' });
            expect(u.ablage.apps.get(appId)?.handydaten).to.deep.equal({
                akku: true,
                anruf: false,
                benachrichtigung: false,
                zonen: false,
                standort: false,
            });
            // Protokoll 3 kennt Zonen und Standort nicht
            expect((await g.naechste()).handydaten).to.deep.equal({
                akku: true,
                anruf: false,
                benachrichtigung: false,
            });
            const texte = Object.values(dialog.formulare[0].schema.items).map(i => de(i.text as ioBroker.Translated));
            expect(texte.join(' ')).to.contain('History-Adapter');
            expect(texte.join(' ')).to.contain('Bewegungsprofil');
            g.schliesse();
        });

        it('Handydaten ohne Zonen: der Hinweis sagt, wo sie entstehen', async () => {
            const { g, appId } = await gekoppelt();
            const dialog = new Dialog([undefined]);
            await u.verwaltung.handydaten(appId, dialog);
            const items = dialog.formulare[0].schema.items;
            expect(Object.keys(items)).to.deep.equal([
                'hinweis',
                'akku',
                'anruf',
                'benachrichtigung',
                'zonen',
                'keineZonen',
                'standort',
                'persoenlich',
            ]);
            expect(items.keineZonen).to.deep.include({ hidden: '!data.zonen' });
            expect(de(items.keineZonen.text)).to.contain('Reiter „Zonen“');
            expect(dialog.formulare[0].optionen?.data).to.include({ zonen: false, standort: false });
            g.schliesse();
        });

        it('Handydaten mit Zonen: Wahl je Zone, entzogene verschwinden, Ausschalten behält die Wahl und sagt es', async () => {
            const { g, appId } = await gekoppelt();
            u.quelle
                .zone('zuhause', { name: 'Zuhause', breite: 50.1, laenge: 6.9, radius: 300 })
                .zone('arbeit', { name: 'Arbeit', breite: 50.2, laenge: 7, radius: 200 });
            const aus = { akku: false, anruf: false, benachrichtigung: false };
            const ein = new Dialog([{ ...aus, zonen: true, zone_zuhause: true, zone_arbeit: true, standort: true }]);
            await u.verwaltung.handydaten(appId, ein);
            const items = ein.formulare[0].schema.items;
            expect(Object.keys(items).filter(k => k.startsWith('zone'))).to.deep.equal([
                'zonen',
                'zone_arbeit',
                'zone_zuhause',
            ]);
            expect(items.zone_arbeit).to.deep.include({ type: 'checkbox', label: 'Arbeit', hidden: '!data.zonen' });
            expect(items, 'kein Stand, solange die App nichts gemeldet hat').not.to.have.property('zonenstand');
            expect(u.ablage.apps.get(appId)).to.deep.include({
                handydaten: { ...aus, zonen: true, standort: true },
                zonenwahl: ['arbeit', 'zuhause'],
            });

            // Die App hat gemeldet; Arbeit wird entzogen
            await u.ablage.schreibeZone(appId, 'arbeit', 'Arbeit', true, 1);
            await u.ablage.schreibeZone(appId, 'zuhause', 'Zuhause', false, 1);
            await u.ablage.schreibe(appId, { 'zonen.aktiv': true, 'zonen.grund': '' });
            const weniger = new Dialog([
                { ...aus, zonen: true, zone_zuhause: true, zone_arbeit: false, standort: true },
            ]);
            await u.verwaltung.handydaten(appId, weniger);
            expect(de(weniger.formulare[0].schema.items.zonenstand.text)).to.equal('Zonen: erkennt Zonen');
            expect(weniger.formulare[0].optionen?.data).to.include({ zone_arbeit: true, zone_zuhause: true });
            expect(u.ablage.apps.get(appId)?.zonenwahl).to.deep.equal(['zuhause']);
            expect([...u.ablage.zonen_.get(appId)!.keys()]).to.deep.equal(['zuhause']);

            // Ausschalten: Wahl und Datenpunkt bleiben, zonen.aktiv und zonen.grund sagen es
            const ab = new Dialog([{ ...aus, zonen: false, zone_zuhause: true, zone_arbeit: false, standort: false }]);
            await u.verwaltung.handydaten(appId, ab);
            expect(u.ablage.apps.get(appId)).to.deep.include({
                handydaten: { ...aus, zonen: false, standort: false },
                zonenwahl: ['zuhause'],
            });
            expect([...u.ablage.zonen_.get(appId)!.keys()]).to.deep.equal(['zuhause']);
            expect(u.ablage.werte_.get(appId)).to.include({
                'zonen.aktiv': false,
                'zonen.grund': 'Im Admin ausgeschaltet',
            });
            const danach = new Dialog([undefined]);
            await u.verwaltung.handydaten(appId, danach);
            expect(de(danach.formulare[0].schema.items.zonenstand.text)).to.equal(
                'Zonen gestört: Im Admin ausgeschaltet',
            );
            g.schliesse();
        });

        it('Handydaten: Eine Zone, die während des Dialogs gelöscht wurde, kommt nicht zurück in die Wahl', async () => {
            const { g, appId } = await gekoppelt();
            u.quelle
                .zone('zuhause', { name: 'Zuhause', breite: 1, laenge: 1, radius: 300 })
                .zone('arbeit', { name: 'Arbeit', breite: 1.01, laenge: 1, radius: 200 });
            const aus = { akku: false, anruf: false, benachrichtigung: false };
            const dialog = new Dialog([
                () => {
                    // In einem anderen Tab gelöscht, während das Formular offen ist
                    u.quelle.zone('arbeit', null);
                    return { ...aus, zonen: true, zone_zuhause: true, zone_arbeit: true, standort: false };
                },
            ]);
            await u.verwaltung.handydaten(appId, dialog);
            expect(u.ablage.apps.get(appId)?.zonenwahl).to.deep.equal(['zuhause']);
            g.schliesse();
        });

        it('Entfernen: Zugang weg, Verbindung sofort mit 4008 getrennt, eine neue Anmeldung scheitert', async () => {
            // Sofort heißt: nicht erst mit der Neuberechnung der Rechte
            await starte(5000);
            const { g, appId, zugang } = await gekoppelt();
            const dialog = new Dialog([true]);
            expect(await u.verwaltung.entferne(appId, dialog)).to.deep.equal({ refresh: 'devices' });
            expect(dialog.verlauf[0]).to.contain('App „Tablet Flur“ entfernen?');
            expect((await g.geschlossen()).code).to.equal(SCHLIESSCODE.entfernt);
            expect(u.ablage.apps.has(appId)).to.equal(false);
            expect(u.log).to.include(`info App ${appId} entfernt`);
            const neu = await Gegenstelle.verbinde(u.port, fp);
            neu.sende({ t: 'hallo', v: 3, app: appId, zugang, geraet });
            expect(await neu.naechste()).to.include({ t: 'fehler', code: 'zugang' });
        });

        it('Entfernen mit Nein ändert nichts', async () => {
            const { g, appId } = await gekoppelt();
            await u.verwaltung.entferne(appId, new Dialog([false]));
            expect(u.ablage.apps.has(appId)).to.equal(true);
            g.schliesse();
        });

        it('eine App, die es nicht mehr gibt, bekommt eine Meldung', async () => {
            const dialog = new Dialog();
            await u.verwaltung.handydaten('abcdefgh', dialog);
            expect(dialog.verlauf).to.deep.equal(['meldung Diese App gibt es nicht mehr.']);
        });

        it('scheitert ioBroker, steht der Fehler im Log und der Admin bekommt eine Meldung', async () => {
            const { g, appId } = await gekoppelt();
            u.ablage.scheitern = true;
            const dialog = new Dialog([{ profil: '' }]);
            expect(await u.verwaltung.profilWaehlen(appId, dialog)).to.deep.equal({ refresh: 'devices' });
            expect(dialog.verlauf.at(-1)).to.equal('meldung Das hat nicht geklappt. Die Ursache steht im Log.');
            expect(u.log).to.include('error Gerätemanager, Profil wählen: Datenbank weg');
            u.ablage.scheitern = false;
            g.schliesse();
        });

        it('Gerätekarte: Name; Verbindung samt Weg aus weg und Akku nur mit eingeschaltetem Akku, alles in einer Zeile', async () => {
            const { g, appId } = await gekoppelt();
            const liste = await u.verwaltung.geraete();
            expect(liste, 'nur Apps, Karten haben einen eigenen Reiter').to.have.length(1);
            const [ohne] = liste;
            expect(ohne).to.deep.include({ id: appId, name: 'Tablet Flur', model: 'Android 15, App 1.0.0' });
            expect(ohne).to.not.have.property('group');
            expect(ohne, 'eingebaute Symbole stünden in einer eigenen Zeile').to.not.have.property('status');
            expect(ohne.indicators, 'leeres weg heißt getrennt').to.deep.equal([
                {
                    id: 'weg',
                    value: { stateId: `${NAMESPACE}.apps.${appId}.weg` },
                    hideIfEmpty: false,
                    levels: [
                        {
                            value: 'lokal',
                            icon: 'fa-wifi',
                            color: '#00ac00',
                            text: { en: 'Home network', de: 'Heimnetz' },
                            tooltip: { en: 'Connected in the home network', de: 'Im Heimnetz verbunden' },
                        },
                        {
                            value: 'fern',
                            icon: 'web',
                            color: '#00ac00',
                            text: { en: 'Relay', de: 'Vermittler' },
                            tooltip: {
                                en: 'Connected on the go via the relay',
                                de: 'Unterwegs über den Vermittler verbunden',
                            },
                        },
                        {
                            icon: 'fa-unlink',
                            color: '#ff0000',
                            text: { en: 'Disconnected', de: 'Getrennt' },
                            tooltip: { en: 'Not connected', de: 'Nicht verbunden' },
                        },
                    ],
                },
            ]);
            await u.ablage.aendere(appId, { handydaten: { akku: true, anruf: false, benachrichtigung: false } });
            const [mit] = await u.verwaltung.geraete();
            expect(mit.indicators?.map(i => i.id)).to.deep.equal(['weg', 'akku']);
            expect(mit.indicators?.[1]).to.deep.include({
                value: { stateId: `${NAMESPACE}.apps.${appId}.akku.stand` },
                showValue: true,
                unit: '%',
            });
            expect(mit.indicators?.[1].levels?.map(l => [l.max, l.icon, l.color])).to.deep.equal([
                [10, 'batteryAlert', '#ff0000'],
                [25, 'battery', '#da8200'],
                [55, 'battery', '#ffcc00'],
                [undefined, 'battery', '#00ac00'],
            ]);
            expect(mit.actions?.map(a => a.id)).to.deep.equal(['profil', 'handydaten', 'entfernen']);
            g.schliesse();
        });
    });
});

describe('Anbindung an dm-utils', () => {
    // Wie das Log in js-controller: Die Methoden brauchen this.
    class Log {
        public readonly meldungen: string[] = [];
        public level = 'info';
        public silly(t: string): void {
            this.meldungen.push(`silly ${t}`);
        }
        public debug(t: string): void {
            this.meldungen.push(`debug ${t}`);
        }
        public info(t: string): void {
            this.meldungen.push(`info ${t}`);
        }
        public warn(t: string): void {
            this.meldungen.push(`warn ${t}`);
        }
        public error(t: string): void {
            this.meldungen.push(`error ${t}`);
        }
    }

    it('Fehler in dm-utils landen im Log, nicht als unbehandelte Ablehnung', async () => {
        const log = new Log();
        let empfange!: (nachricht: unknown) => void;
        const adapter = {
            log,
            on: (ereignis: string, fn: (nachricht: unknown) => void) => {
                if (ereignis === 'message') {
                    empfange = fn;
                }
            },
        } as unknown as AdapterInstance;
        const still: Protokoll = {
            debug: () => undefined,
            info: () => undefined,
            warn: () => undefined,
            error: () => undefined,
        };
        const kopplungsseite = new Kopplungsseite({ namespace: NAMESPACE });
        const verwaltung = new Verwaltung({
            namespace: NAMESPACE,
            log: still,
            betrieb: () => undefined,
            kopplungsseite,
            fernsehseite: new Fernsehseite({ namespace: NAMESPACE }),
        });
        new Geraete(adapter, verwaltung);
        const unbehandelt: unknown[] = [];
        const fang = (grund: unknown): number => unbehandelt.push(grund);
        process.on('unhandledRejection', fang);
        try {
            empfange({ command: 'dm:deviceInfo', message: 'abcdefgh', from: 'system.adapter.javascript.0', _id: 1 });
            empfange({ command: 'dm:instanceAction', from: 'system.adapter.javascript.0', _id: 2 });
            await new Promise(r => setTimeout(r, 20));
        } finally {
            process.off('unhandledRejection', fang);
        }
        expect(unbehandelt).to.deep.equal([]);
        expect(log.meldungen.filter(m => m.startsWith('error'))).to.have.length(2);
    });
});
