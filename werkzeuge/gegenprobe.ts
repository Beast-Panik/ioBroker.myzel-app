// Gegenprobe für die Android-App (KONZEPT-ANDROID.md, Abschnitt 10): Kern, Dienst und Heimnetz des Adapters mit dem
// ioBroker im Speicher. Die Kotlin-Tests schicken Befehle als JSON-Zeilen auf stdin und lesen je Befehl eine Antwortzeile
// auf stdout. Dazu prüft „pruefe“ beliebige Nachrichten mit denselben Schemata wie der Adapter.
import readline from 'node:readline';
import { adapterPruefer, appPruefer } from '../src/app/dienst';
import { planAusDatei } from '../src/app/grundriss';
import type { Profil } from '../src/app/rechte';
import { type Server, starteServer } from '../src/app/server';
import { adapterSchluessel, neuesFerngeheimnis, vermittlerHash } from '../src/basis/fernschluessel';
import { GRENZEN, type Protokoll } from '../src/basis/grenzen';
import type { Kopplungsanfrage } from '../src/app/anmeldetypen';
import { qrInhalt } from '../src/app/kopplungslink';
import { neueAdapterId } from '../src/basis/kodierung';
import { erzeugeIdentitaet, fingerabdruck } from '../src/basis/zertifikat';
import { NAMESPACE, Speicherablage, Speicherquelle } from '../test/speicher';
import { hinterTls, type Vermittler, Vermittlernachbau } from '../test/vermittler';

type Befehl = Record<string, any>;

const familie: Profil = {
    name: 'Familie',
    raeume: [{ enum: 'enum.rooms.wohnzimmer', recht: 'schreiben' }],
    karten: [],
    gesperrt: [],
};

async function main(): Promise<void> {
    const log: string[] = [];
    const protokoll: Protokoll = {
        debug: t => log.push(`debug ${t}`),
        info: t => log.push(`info ${t}`),
        warn: t => log.push(`warn ${t}`),
        error: t => log.push(`error ${t}`),
    };
    const quelle = new Speicherquelle(protokoll)
        .objekt_('system.config', { type: 'config', common: { language: 'de' } })
        .datenpunkt(
            'zigbee.0.lampe.state',
            { type: 'boolean', role: 'switch.light', name: { de: 'Lampe', en: 'Lamp' } },
            false,
        )
        .datenpunkt('zigbee.0.lampe.helligkeit', { type: 'number', min: 0, max: 100, unit: '%' }, 40)
        .datenpunkt(
            'zigbee.0.sensor.temperatur',
            { type: 'number', write: false, unit: '°C', name: { de: 'Temperatur', en: 'Temperature' } },
            21.5,
        )
        .datenpunkt('zigbee.0.tuer.offen', { type: 'boolean' }, false)
        .datenpunkt('zigbee.0.melder.occupancy', { type: 'boolean' }, false)
        .datenpunkt('zigbee.0.tuer.opened', { type: 'boolean', role: 'sensor.door' }, false)
        .raum('wohnzimmer', { de: 'Wohnzimmer', en: 'Living room' }, [])
        .etage('eg', { name: 'Erdgeschoss', kurz: 'EG', position: 0, raeume: ['enum.rooms.wohnzimmer'] })
        .karte('wohnzimmerlampe', {
            name: 'Wohnzimmerlampe',
            typ: 'lampe',
            raum: 'enum.rooms.wohnzimmer',
            teile: { schalten: 'zigbee.0.lampe.state', helligkeit: 'zigbee.0.lampe.helligkeit' },
        })
        .karte('klima', {
            name: 'Klima',
            typ: 'messwert',
            raum: 'enum.rooms.wohnzimmer',
            teile: { wert1: 'zigbee.0.sensor.temperatur' },
        })
        .karte('tuer', { name: 'Tür', typ: 'schalter', raum: '', teile: { schalten: 'zigbee.0.tuer.offen' } })
        .profil('familie', familie);
    const ablage = new Speicherablage(quelle);
    const adapterId = neueAdapterId();
    const identitaet = erzeugeIdentitaet('myzel-app', adapterId);
    // Mit GEGENPROBE_FERN=1 der Nachbau des Vermittlers hinter TLS wie NPM Plus (KONZEPT-FERNZUGANG.md, Abschnitt 14).
    // Braucht openssl; ohne steht in der Bereitmeldung kein vermittler.
    const ferngeheimnis = neuesFerngeheimnis();
    let nachbau: Vermittlernachbau | undefined;
    let vermittler: Vermittler | undefined;
    if (process.env.GEGENPROBE_FERN === '1') {
        nachbau = await Vermittlernachbau.starte(vermittlerHash(adapterSchluessel(ferngeheimnis)));
        vermittler = await hinterTls(nachbau);
        if (!vermittler) {
            await nachbau.beende();
            nachbau = undefined;
        }
    }
    // Über den Vermittler kennt der Adapter keine Adresse aus der Verbindung; willkommen braucht aber eine.
    let heimadressen: string[] = [];
    let bereit!: () => void;
    const laeuft = new Promise<void>(r => (bereit = r));
    let alarmlage = { aktiv: false, seit: 0 };
    let scharf = { an: false, ab: 0 };
    const server: Server = await starteServer({
        adapterId,
        identitaet,
        ablage,
        port: 0,
        adressen: () => heimadressen,
        katalog: quelle.katalog,
        zustaende: quelle,
        log: protokoll,
        zustand: l => l && bereit(),
        // Häufige Pings: Jeder Test prüft so nebenbei, dass die App sie beantwortet
        grenzen: { ...GRENZEN, pingMs: 300, totMs: 2000 },
        neuberechnungMs: 50,
        nachlaufMs: 150,
        textLaenge: 1000,
        hinweisFristMs: 60_000,
        namespace: NAMESPACE,
        alarm: {
            melder: [
                { ort: 'Wohnzimmer', id: 'zigbee.0.melder.occupancy' },
                { ort: 'Eingangstür', id: 'zigbee.0.tuer.opened' },
            ],
            profile: ['familie'],
            ablage: {
                lies: () => Promise.resolve(alarmlage),
                schreibe: (aktiv, seit) => {
                    alarmlage = { aktiv, seit };
                    return Promise.resolve();
                },
                schreibeVerlauf: () => Promise.resolve(),
            },
            scharf: {
                lies: () => Promise.resolve(scharf),
                schreibe: (an, ab) => {
                    scharf = { an, ab };
                    return Promise.resolve();
                },
            },
        },
        // Etwa GEGENPROBE_VERSIONEN=3 für einen Adapter vor Protokoll 4
        versionen: process.env.GEGENPROBE_VERSIONEN?.split(',').map(Number),
        ...(vermittler && {
            fernablage: {
                lies: () => Promise.resolve({ adresse: vermittler.adresse, geheimnis: ferngeheimnis }),
                schreibe: () => Promise.resolve(),
            },
        }),
    });
    await laeuft;
    quelle.beiAenderung = (id, state) => server.geaendert(id, state);
    const port = server.heimnetz.port!;
    if (vermittler) {
        heimadressen = [`127.0.0.1:${port}`];
    }
    const zuApp = adapterPruefer();
    const zumAdapter = appPruefer();
    let anfrage: Kopplungsanfrage | undefined;

    const befehle: Record<string, (b: Befehl) => unknown> = {
        kopplung: b => {
            const { geheimnis } = server.kopplung.starte();
            const adressen: string[] = Array.isArray(b.adressen) ? b.adressen : [`127.0.0.1:${port}`];
            return {
                geheimnis,
                link: qrInhalt({ adapterId, fingerabdruck: fingerabdruck(identitaet.zertifikat), geheimnis, adressen }),
            };
        },
        warte: async b => {
            anfrage = await server.kopplung.warte(b.ms ?? 5000);
            return anfrage ? { name: anfrage.nachricht.name, geraet: anfrage.nachricht.geraet } : { name: null };
        },
        annehmen: async b => ({
            app: anfrage && (await server.dienst.kopplungAnnehmen(anfrage, b.profil ?? 'familie')),
        }),
        ablehnen: () => {
            if (anfrage) {
                server.kopplung.ablehnen(anfrage);
            }
            return {};
        },
        // Kopplung mit Code: das Fenster im Admin auf und zu, dann der eingegebene Code
        fenster: b => {
            if (b.auf) {
                server.codekopplung.oeffne();
            } else {
                server.codekopplung.schliesse();
            }
            return {};
        },
        code: async b => {
            const a = server.codekopplung.pruefe(b.code);
            return { app: a ? await server.dienst.fernseherAnnehmen(a, b.profil ?? 'familie') : null };
        },
        abbrechen: () => {
            server.kopplung.brichAb();
            return {};
        },
        extern: b => {
            quelle.extern(b.id, b.val, b.ack ?? true, b.ts);
            return {};
        },
        zustand: b => ({ zustand: quelle.zustaende_.get(b.id) ?? null }),
        profil: b => {
            quelle.profil(b.id, b.profil);
            return {};
        },
        karte: b => {
            quelle.karte(b.id, b.karte ?? null);
            return {};
        },
        handydaten: async b => {
            await ablage.aendere(b.app, { handydaten: b.handydaten, ...(b.zonenwahl && { zonenwahl: b.zonenwahl }) });
            return {};
        },
        // Eine Zone im Reiter anlegen, ändern oder mit zone null löschen
        zone: b => {
            quelle.zone(b.id, b.zone ?? null);
            return {};
        },
        // Datenpunkte unter zonen und die Vorschläge für Mittelpunkte
        appzonen: b => ({
            zonen: Object.fromEntries(ablage.zonen_.get(b.app) ?? []),
            vorschlaege: server.dienst.mittelpunktvorschlaege(),
        }),
        // Freigabe des Fernzugangs, wie im Reiter; wartet, bis der Vermittler die Liste hat
        fern: async b => {
            await ablage.aendere(b.app, { fern: b.an });
            quelle.app(b.app, ablage.apps.get(b.app));
            server.fern!.appsGeaendert();
            const hashes = (): number =>
                (nachbau?.steuer.at(-1) as { hashes?: string[] } | undefined)?.hashes?.length ?? -1;
            const vorher = nachbau?.steuer.length ?? 0;
            for (let i = 0; i < 50 && (nachbau?.steuer.length ?? 0) === vorher; i++) {
                await new Promise(r => setTimeout(r, 50));
            }
            return { hashes: hashes() };
        },
        // Sitzungen beim Vermittler, etwa um einen Abbruch von außen nachzustellen
        vermittler: b => {
            if (b.trennen && nachbau) {
                for (const s of nachbau.sitzungen.values()) {
                    s.app.terminate();
                }
            }
            return { sitzungen: nachbau?.sitzungen.size ?? 0, steuerung: !!nachbau?.steuerung };
        },
        entfernen: async b => {
            await server.dienst.entferne(b.app);
            return {};
        },
        // Wie ein fehlerhaftes object set: Das Objekt der App ist da, aber nicht lesbar, bis heilen
        beschaedigen: b => {
            const objekt = { type: 'device', native: { ...ablage.apps.get(b.app), handydaten: 'kaputt' } };
            ablage.beschaedigt_.set(b.app, objekt);
            quelle.objekt_(`${NAMESPACE}.apps.${b.app}`, objekt);
            return {};
        },
        heilen: b => {
            ablage.beschaedigt_.delete(b.app);
            quelle.app(b.app, ablage.apps.get(b.app));
            return {};
        },
        hinweis: b => {
            const state = ablage.skript(b.app, 'hinweis.senden', b.val);
            server.geaendert(`${NAMESPACE}.apps.${b.app}.hinweis.senden`, state);
            return {};
        },
        // Wie ein Skript, das alarm.aktiv schreibt; ohne an nur lesen
        alarm: b => {
            if (typeof b.an === 'boolean') {
                const state = {
                    val: b.an,
                    ack: false,
                    ts: Date.now(),
                    lc: Date.now(),
                    from: 'system.adapter.javascript.0',
                };
                server.geaendert(`${NAMESPACE}.alarm.aktiv`, state);
            }
            return alarmlage;
        },
        scharf: () => scharf,
        // Wie der Reiter „Grundriss“; ohne datei gelöscht
        grundriss: b => {
            const plan = b.datei === undefined ? undefined : planAusDatei(b.datei);
            if (Array.isArray(plan)) {
                return { fehler: plan };
            }
            server.dienst.grundrissGeaendert(
                plan && { plan, raeume: {}, stellen: {}, profile: ['familie'], drehung: 0 },
            );
            return {};
        },
        appwerte: b => ({ werte: ablage.werte_.get(b.app) ?? null, geschrieben: ablage.geschrieben }),
        ordner: b => ({ ordner: Object.fromEntries(ablage.ordner_.get(b.app) ?? []) }),
        pruefe: b => {
            let daten: unknown;
            try {
                daten = JSON.parse(b.text);
            } catch {
                return { fehler: ['kein JSON'] };
            }
            return { fehler: (b.richtung === 'an-app' ? zuApp : zumAdapter).pruefe(daten) };
        },
        pruefeAlle: b => ({
            fehler: (b.texte as string[]).map(text =>
                (b.richtung === 'an-app' ? zuApp : zumAdapter).pruefe(JSON.parse(text)),
            ),
        }),
        log: () => ({ log }),
        ende: async () => {
            await server.beende();
            await vermittler?.beende();
            return {};
        },
    };

    const aus = (o: unknown): void => {
        process.stdout.write(`${JSON.stringify(o)}\n`);
    };
    // Bis die Steuerverbindung steht, antwortet der Vermittler Apps mit 503
    for (let i = 0; i < 100 && vermittler && server.fern?.stand.art !== 'verbunden'; i++) {
        await new Promise(r => setTimeout(r, 50));
    }
    aus({
        bereit: true,
        port,
        adapterId,
        fingerabdruck: fingerabdruck(identitaet.zertifikat),
        grenzen: GRENZEN,
        ...(vermittler && { vermittler: { adresse: vermittler.adresse, zertifikat: vermittler.zertifikat } }),
    });
    const zeilen = readline.createInterface({ input: process.stdin, terminal: false });
    for await (const zeile of zeilen) {
        const b = JSON.parse(zeile) as Befehl;
        try {
            const handlung = befehle[b.b];
            aus(
                handlung
                    ? { ok: true, ...((await handlung(b)) as object) }
                    : { ok: false, fehler: `unbekannt: ${b.b}` },
            );
        } catch (fehler) {
            aus({ ok: false, fehler: (fehler as Error).message });
        }
        if (b.b === 'ende') {
            process.exit(0);
        }
    }
    await server.beende();
}

void main();
