import * as utils from '@iobroker/adapter-core';
import gemeinsam from '../protokoll/v1/gemeinsam.schema.json';
import { type Betrieb, Geraete, Verwaltung, adminOffen } from './admin/geraete';
import type { Ablehnung } from './admin/eintraege';
import { FERNBEFEHLE, type Fernbetrieb, Fernseite } from './admin/fernseite';
import { FERNSEHBEFEHLE, Fernsehseite } from './admin/fernsehseite';
import { GRUNDRISSBEFEHLE, Grundrissseite } from './admin/grundrissseite';
import { KARTENBEFEHLE, Kartenseite } from './admin/kartenseite';
import { KOPPLUNGSBEFEHLE, Kopplungsseite } from './admin/kopplungsseite';
import { PROFILBEFEHLE, Profilseite } from './admin/profilseite';
import { RAUMBEFEHLE, Raumseite } from './admin/raumseite';
import { ZONENBEFEHLE, Zonenseite } from './admin/zonenseite';
import { type Alarmablage, liesMelder } from './app/alarm';
import type { Scharfablage } from './app/scharf';

import { type Grundrissablage, alsGrundriss } from './app/grundriss';
import { type Ferneinstellung, istVermittleradresse } from './app/fernzugang';
import { Katalog } from './app/katalog';
import { IoBrokerAblage, IoBrokerQuelle, appIdAus } from './app/objekte';
import { kartenmaengel } from './app/rechte';
import { stelleUm } from './app/umstellung';
import { type Server, starteServer } from './app/server';
import { type Uebersicht, Uebersichtspflege } from './app/uebersicht';
import { WETTERQUELLE } from './app/wetter';
import { neueAdapterId } from './basis/kodierung';
import { erstellePruefer } from './basis/schema';
import { type Identitaet, erzeugeIdentitaet, fingerabdruck, pruefeIdentitaet } from './basis/zertifikat';
import { pruefeEinstellungen } from './einstellungen';
import { automatischeAdressen } from './basis/heimnetz';

// Name im Zertifikat; ändert er sich, verlieren alle Apps ihren Pin
const PRODUKT = 'myzel-app';
const IDENTITAET = 'identitaet';
const FERNZUGANG = 'fernzugang';
const GRUNDRISS = 'grundriss';
const pruefeAdapterId = erstellePruefer({ $ref: `${gemeinsam.$id}#/$defs/adapterId` }, [gemeinsam]);

function alsJson(roh: unknown): unknown {
    try {
        return JSON.parse(String(roh));
    } catch {
        return undefined;
    }
}

class MyzelApp extends utils.Adapter {
    private server?: Server;
    private katalog?: Katalog;
    private betrieb?: Betrieb;
    private uebersicht?: Uebersichtspflege;
    private seiten: [readonly string[], { beantworte(befehl: string, roh: unknown): Promise<unknown> }][] = [];
    private beendet = false;

    public constructor(options: Partial<utils.AdapterOptions> = {}) {
        super({
            ...options,
            name: 'myzel-app',
        });
        this.on('ready', this.onReady.bind(this));
        this.on('stateChange', (id, state) => this.server?.geaendert(id, state));
        this.on('objectChange', (id, objekt) => {
            this.katalog?.geaendert(id, objekt);
            if (appIdAus(this.namespace, id)) {
                this.server?.fern?.appsGeaendert();
                this.uebersicht?.geaendert();
            } else if (id === 'system.config' || id.startsWith(`${this.namespace}.zonen.`)) {
                this.uebersicht?.geaendert();
            }
        });
        this.on('message', obj => void this.beantworte(obj));
        this.on('unload', this.onUnload.bind(this));
    }

    private async onReady(): Promise<void> {
        // Vor dem Start, damit der Gerätemanager auch antwortet, wenn der Start scheitert. Nicht im Konstruktor:
        // Dort gibt es this.log noch nicht.
        const kopplungsseite = new Kopplungsseite({ namespace: this.namespace });
        const fernsehseite = new Fernsehseite({ namespace: this.namespace });
        const betrieb = (): Betrieb | undefined => this.betrieb;
        new Geraete(
            this,
            new Verwaltung({ namespace: this.namespace, log: this.log, betrieb, kopplungsseite, fernsehseite }),
        );
        const objekte = new IoBrokerQuelle(this);
        const seite = {
            namespace: this.namespace,
            katalog: () => this.katalog,
            ablage: new IoBrokerAblage(this),
            log: this.log,
            alleObjekte: () => objekte.alleObjekte(),
            aendereRaum: (raum: string, aendere: (mitglieder: string[]) => string[]) =>
                objekte.aendereRaum(raum, aendere),
        };
        this.seiten = [
            [KOPPLUNGSBEFEHLE, kopplungsseite],
            [FERNSEHBEFEHLE, fernsehseite],
            [KARTENBEFEHLE, new Kartenseite(seite)],
            [PROFILBEFEHLE, new Profilseite(seite)],
            [RAUMBEFEHLE, new Raumseite(seite)],
            [
                GRUNDRISSBEFEHLE,
                new Grundrissseite({
                    namespace: this.namespace,
                    katalog: () => this.katalog,
                    ablage: this.grundrissablage(),
                    // Mängel nennt schon der Start
                    stellen: () => [...new Set(liesMelder(this.config.alarmmelder).map(m => m.ort))],
                    geaendert: g => this.server?.dienst.grundrissGeaendert(g),
                    log: this.log,
                }),
            ],
            [FERNBEFEHLE, new Fernseite({ namespace: this.namespace, betrieb: () => this.fernbetrieb() })],
            [
                ZONENBEFEHLE,
                new Zonenseite({
                    ...seite,
                    apps: () => this.betrieb?.ablage,
                    vorschlaege: () => this.betrieb?.dienst.mittelpunktvorschlaege() ?? [],
                }),
            ],
        ];
        try {
            await this.starte();
        } catch (fehler) {
            this.log.error(`Start fehlgeschlagen, der Server läuft nicht: ${(fehler as Error).message}`);
        }
    }

    private async starte(): Promise<void> {
        await this.setStateAsync('info.connection', false, true);
        await this.setStateAsync('info.fernzugang', false, true);

        const fehler = pruefeEinstellungen(this.config);
        if (fehler.length > 0) {
            this.log.error(`Einstellungen ungültig, der Server startet nicht: ${fehler.join('; ')}`);
            return;
        }
        const identitaet = await this.identitaet();
        if (!identitaet) {
            return;
        }
        const fp = fingerabdruck(identitaet.zertifikat);
        this.log.info(`Fingerabdruck des Zertifikats: ${fp}`);

        const quelle = new IoBrokerQuelle(this);
        const ablage = new IoBrokerAblage(this);
        const adressen = (): string[] =>
            this.config.adressen.length > 0 ? this.config.adressen : automatischeAdressen(this.config.port);
        await stelleUm(this.namespace, quelle, this.config, ablage, this.log).catch((fehler: Error) =>
            this.log.error(`Umstellung auf Karten- und Profilobjekte: ${fehler.message}`),
        );
        const katalog = new Katalog(this.namespace, this.log, quelle);
        await this.subscribeForeignObjectsAsync('*');
        await katalog.lade();
        this.katalog = katalog;
        this.log.info(
            `${katalog.anzahl} Datenpunkte, ${katalog.karten().length} Karten und ` +
                `${katalog.alleProfile().length} Profile im Katalog`,
        );
        for (const mangel of kartenmaengel(katalog)) {
            this.log.warn(mangel);
        }
        const roh = await this.grundrissablage().lies();
        const grundriss = roh === undefined ? undefined : alsGrundriss(roh);
        if (Array.isArray(grundriss)) {
            this.log.warn(`Grundriss unbrauchbar, die Apps bekommen keinen: ${grundriss.join('; ')}`);
        }
        const server = await starteServer({
            adapterId: identitaet.adapterId,
            namespace: this.namespace,
            identitaet,
            ablage,
            katalog,
            zustaende: quelle,
            port: this.config.port,
            adressen,
            log: this.log,
            zustand: laeuft => void this.setStateAsync('info.connection', laeuft, true),
            nachlaufMs: this.config.nachlaufMin * 60_000,
            textLaenge: this.config.textLaenge,
            hinweisFristMs: this.config.hinweisFristMin * 60_000,
            alarm: {
                melder: this.config.alarmmelder,
                profile: this.config.alarmprofile,
                ablage: this.alarmablage(),
                scharf: this.config.alarmscharf ? this.scharfablage() : undefined,
            },
            grundriss: Array.isArray(grundriss) ? undefined : grundriss,
            fernablage: { lies: () => this.liesFernzugang(), schreibe: e => this.schreibeFernzugang(e) },
            fernVerbunden: ja => void this.setStateAsync('info.fernzugang', ja, true),
        });
        if (this.beendet) {
            await server.beende();
            return;
        }
        this.server = server;
        this.betrieb = {
            adapterId: identitaet.adapterId,
            fingerabdruck: fp,
            adressen,
            kopplung: server.kopplung,
            codekopplung: server.codekopplung,
            dienst: server.dienst,
            katalog,
            ablage,
            adminOhneAnmeldung: () => this.adminOhneAnmeldung(),
        };
        await this.subscribeStatesAsync('alarm.*');
        // Zwischen dem Lesen beim Start und dem Abonnieren kann ein Skript geschrieben haben
        for (const id of ['alarm.aktiv', 'alarm.scharf', 'alarm.abwesend']) {
            const state = await this.getStateAsync(id);
            if (state && !state.ack) {
                server.geaendert(`${this.namespace}.${id}`, state);
            }
        }
        await this.subscribeStatesAsync('apps.*.hinweis.senden');
        await server.dienst.holeHinweiseNach();
        // Gibt es myzel-displays nicht, kommt hier nie etwas an
        await this.subscribeForeignStatesAsync(WETTERQUELLE);
        server.geaendert(WETTERQUELLE, await this.getForeignStateAsync(WETTERQUELLE).catch(() => null));
        this.uebersicht = new Uebersichtspflege({
            lies: () => this.liesUebersicht(ablage, katalog),
            schreibe: json => this.setStateAsync('info.uebersicht', json, true),
            log: this.log,
        });
        await this.uebersicht.aktualisiere();
        const offen = await this.adminOhneAnmeldung().catch(() => []);
        if (offen.length > 0) {
            this.log.warn(adminOffen(offen).de);
        }
    }

    // Die Seiten in den Reitern Karten, Räume, Profile, Fernzugang und Zonen (admin/jsonConfig.json) und im Dialog zum
    // Koppeln
    private async beantworte(obj: ioBroker.Message): Promise<void> {
        if (obj?.command === 'alarmprofile' && obj.callback) {
            const profile = this.katalog?.alleProfile() ?? [];
            this.sendTo(
                obj.from,
                obj.command,
                profile.map(([value, p]) => ({ value, label: p.name })),
                obj.callback,
            );
            return;
        }
        const seite = this.seiten.find(([befehle]) => befehle.includes(obj?.command))?.[1];
        if (!obj?.callback || !seite) {
            return;
        }
        let antwort: unknown;
        try {
            antwort = await seite.beantworte(obj.command, obj.message);
        } catch (fehler) {
            this.log.warn(`${obj.command}: ${(fehler as Error).message}`);
            antwort = { fehler: 'gescheitert', einzelheiten: [(fehler as Error).message] } satisfies Ablehnung;
        }
        this.sendTo(obj.from, obj.command, antwort ?? null, obj.callback);
    }

    private alarmablage(): Alarmablage {
        return {
            lies: async () => ({
                aktiv: (await this.getStateAsync('alarm.aktiv'))?.val === true,
                seit: Number((await this.getStateAsync('alarm.seit'))?.val) || 0,
                verlauf: alsJson((await this.getStateAsync('alarm.verlauf'))?.val),
            }),
            schreibe: async (aktiv, seit) => {
                if (aktiv) {
                    await this.setStateAsync('alarm.seit', seit, true);
                }
                await this.setStateAsync('alarm.aktiv', aktiv, true);
            },
            schreibeVerlauf: async verlauf => {
                await this.setStateAsync('alarm.verlauf', JSON.stringify(verlauf), true);
            },
        };
    }

    private scharfablage(): Scharfablage {
        return {
            lies: async () => ({
                an: (await this.getStateAsync('alarm.scharf'))?.val === true,
                ab: Number((await this.getStateAsync('alarm.scharfAb'))?.val) || 0,
            }),
            schreibe: async (an, ab) => {
                await this.setStateAsync('alarm.scharfAb', ab, true);
                await this.setStateAsync('alarm.scharf', an, true);
                await this.setStateAsync('alarm.abwesend', an, true);
            },
        };
    }

    // Eigenes Objekt wie identitaet: Eine alte Admin-Seite schriebe sonst beim Speichern den vorigen Plan zurück
    private grundrissablage(): Grundrissablage {
        return {
            lies: async () => (await this.getObjectAsync(GRUNDRISS))?.native,
            schreibe: async g => {
                if (g) {
                    await this.setObjectAsync(GRUNDRISS, {
                        type: 'config',
                        common: { name: { de: 'Grundriss für die Apps', en: 'Floor plan for the apps' } },
                        native: g,
                    });
                } else if (await this.getObjectAsync(GRUNDRISS)) {
                    await this.delObjectAsync(GRUNDRISS);
                }
            },
        };
    }

    private async liesUebersicht(ablage: IoBrokerAblage, katalog: Katalog): Promise<Uebersicht> {
        const apps: [string, string][] = [];
        for (const appId of await ablage.alle()) {
            const app = await ablage.lies(appId);
            if (app) {
                apps.push([app.name, appId]);
            }
        }
        apps.sort(([a, x], [b, y]) => a.localeCompare(b, katalog.sprache) || x.localeCompare(y));
        return { apps, zonen: katalog.zonen().map(([id, zone]) => [zone.name, id]) };
    }

    private fernbetrieb(): Fernbetrieb | undefined {
        const fern = this.server?.fern;
        const b = this.betrieb;
        const katalog = this.katalog;
        return fern && b && katalog
            ? { fern, ablage: b.ablage, verbindungen: () => b.dienst.verbindungen(), sprache: katalog.sprache }
            : undefined;
    }

    private async adminOhneAnmeldung(): Promise<string[]> {
        const praefix = 'system.adapter.admin.';
        const ansicht = await this.getObjectViewAsync('system', 'instance', {
            startkey: praefix,
            endkey: `${praefix}香`,
        });
        return ansicht.rows
            .filter(r => r.value?.common?.enabled === true && r.value.native?.auth !== true)
            .map(r => r.id.slice('system.adapter.'.length));
    }

    // Eigenes Objekt statt Instanz-Einstellungen: Eine Admin-Seite, die vor dem ersten Start geöffnet wurde, schreibt beim
    // Speichern ihren alten Stand zurück und würde die Identität sonst löschen. Alle Apps müssten dann neu koppeln.
    private async identitaet(): Promise<(Identitaet & { adapterId: string }) | undefined> {
        const objekt = await this.getObjectAsync(IDENTITAET);
        if (!objekt) {
            const adapterId = neueAdapterId();
            const neu = erzeugeIdentitaet(PRODUKT, adapterId);
            await this.setObjectAsync(IDENTITAET, {
                type: 'config',
                common: { name: { de: 'Identität für die Apps', en: 'Identity for the apps' } },
                native: { adapterId, zertifikat: neu.zertifikat, schluessel: this.encrypt(neu.schluessel) },
            });
            this.log.info('Schlüssel und Zertifikat erzeugt');
            return { adapterId, ...neu };
        }
        const { adapterId, zertifikat, schluessel } = objekt.native as Record<string, unknown>;
        let grund: string | undefined = 'unvollständig';
        let gespeichert: (Identitaet & { adapterId: string }) | undefined;
        if (typeof adapterId === 'string' && typeof zertifikat === 'string' && typeof schluessel === 'string') {
            gespeichert = { adapterId, zertifikat, schluessel: this.decrypt(schluessel) };
            grund =
                pruefeAdapterId(adapterId).length > 0
                    ? 'Adapter-ID ungültig'
                    : pruefeIdentitaet(PRODUKT, adapterId, gespeichert);
        }
        if (grund) {
            this.log.error(
                `Identität in ${this.namespace}.${IDENTITAET} unbrauchbar (${grund}), der Server startet nicht. ` +
                    'Abhilfe: Objekt löschen und Instanz neu starten, danach alle Apps neu koppeln.',
            );
            return undefined;
        }
        return gespeichert;
    }

    // Eigenes Objekt wie identitaet, aus demselben Grund. Ein unbrauchbares Geheimnis gilt als fehlend und wird neu erzeugt.
    private async liesFernzugang(): Promise<Ferneinstellung | undefined> {
        const n = (await this.getObjectAsync(FERNZUGANG))?.native as Record<string, unknown> | undefined;
        if (typeof n?.adresse !== 'string' || typeof n.geheimnis !== 'string') {
            return undefined;
        }
        let geheimnis = '';
        try {
            geheimnis = this.decrypt(n.geheimnis);
        } catch {
            // wie unbrauchbar
        }
        if (!/^[A-Za-z0-9_-]{43}$/.test(geheimnis)) {
            this.log.warn(`Geheimnis in ${this.namespace}.${FERNZUGANG} unbrauchbar, wird neu erzeugt`);
            return undefined;
        }
        // Das Objekt kann jeder mit Schreibrecht ändern; ohne äußeres TLS ginge der Adapterschlüssel im Klartext hinaus
        if (n.adresse && !istVermittleradresse(n.adresse)) {
            this.log.warn(`Adresse in ${this.namespace}.${FERNZUGANG} ungültig, der Fernzugang bleibt aus`);
            return { adresse: '', geheimnis };
        }
        return { adresse: n.adresse, geheimnis };
    }

    private async schreibeFernzugang(e: Ferneinstellung): Promise<void> {
        await this.setObjectAsync(FERNZUGANG, {
            type: 'config',
            common: { name: { de: 'Fernzugang über den Vermittler', en: 'Remote access via relay' } },
            native: { adresse: e.adresse, geheimnis: this.encrypt(e.geheimnis) },
        });
    }

    private onUnload(callback: () => void): void {
        try {
            this.beendet = true;
            this.uebersicht?.beende();
            void this.setState('info.connection', false, true);
            void this.setState('info.fernzugang', false, true);
            (this.server?.beende() ?? Promise.resolve())
                .catch((fehler: Error) => this.log.error(`Fehler beim Beenden: ${fehler.message}`))
                .finally(callback);
        } catch (error) {
            this.log.error(`Fehler beim Beenden: ${(error as Error).message}`);
            callback();
        }
    }
}

if (require.main !== module) {
    module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new MyzelApp(options);
} else {
    (() => new MyzelApp())();
}
