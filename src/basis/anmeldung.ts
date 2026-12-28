import type { Protokoll } from './grenzen';
import { SCHLIESSCODE, type Verbindung } from './kern';
import type { Kopplung } from './kopplung';
import type { Nachrichtenpruefer } from './schema';

// Was jede Gegenstelle beim Anmelden mitbringt; die übrigen Felder legt jeder Adapter in seinem Schema fest.
export interface HalloBasis {
    t: 'hallo';
    v: number;
    zugang: string;
}

export interface KoppelnBasis {
    t: 'koppeln';
    v: number;
    geheimnis: string;
}

export const ANMELDENACHRICHTEN: readonly string[] = ['hallo', 'koppeln'];

// beschaedigt: Objekt der App da, aber nicht lesbar; der Zugang passt oder lässt sich nicht prüfen
export type Zugangspruefung = 'ok' | 'unbekannt' | 'falsch' | 'beschaedigt';

export interface Anmeldeziel<H extends HalloBasis> {
    // Wer sich anmeldet, etwa die App-ID aus hallo.app
    kennung(hallo: H): string;
    pruefeZugang(kennung: string, zugang: string): Promise<Zugangspruefung>;
    angemeldet(verbindung: Verbindung, hallo: H): Promise<void>;
}

export interface AnmeldungOptionen<H extends HalloBasis, K extends KoppelnBasis> {
    pruefer: Nachrichtenpruefer;
    kopplung: Kopplung<K>;
    fehlversuch: (adresse: string) => void;
    ziel: Anmeldeziel<H>;
    log: Protokoll;
    // Für das Log: name „App“ mit genitiv „der App“, „Display“ mit „des Displays“
    gegenstelle: { name: string; genitiv: string };
    // Weitere erste Nachrichten, die der Adapter selbst behandelt, nur aus dem Heimnetz (Displays: Kopplung mit Code).
    // Der Behandler übernimmt die Verbindung: weitere Nachrichten, Frist, Ablehnung.
    weitere?: Record<string, (v: Verbindung, nachricht: Record<string, unknown>) => void>;
}

export class Anmeldung<H extends HalloBasis, K extends KoppelnBasis> {
    public constructor(private readonly o: AnmeldungOptionen<H, K>) {}

    public begruesse(v: Verbindung): void {
        let erhalten = false;
        v.empfaenger = text => {
            if (erhalten) {
                this.lehneAb(v, 'ungueltig', 'weitere Nachricht vor Abschluss der Anmeldung');
                return;
            }
            erhalten = true;
            this.erste(v, text).catch((fehler: Error) => {
                this.o.log.error(`Anmeldung von ${v.herkunft.adresse}: ${fehler.message}`);
                v.sendeFehler('intern');
                v.schliesse(SCHLIESSCODE.intern, 'interner Fehler');
            });
        };
    }

    private async erste(v: Verbindung, text: string | undefined): Promise<void> {
        const gelesen = this.o.pruefer.lies(text, Date.now());
        if (gelesen.art === 'version') {
            this.o.log.warn(
                `Anmeldung von ${v.herkunft.adresse} abgelehnt: Protokollversion ${gelesen.v} nicht unterstützt`,
            );
            v.sendeFehler('version', { unterstuetzt: this.o.pruefer.versionen });
            v.schliesse(SCHLIESSCODE.version, 'Version');
        } else if (gelesen.art === 'ungueltig') {
            this.lehneAb(v, 'ungueltig', gelesen.grund);
        } else if (gelesen.nachricht.t === 'hallo') {
            const hallo = gelesen.nachricht as unknown as H;
            const kennung = this.o.ziel.kennung(hallo);
            if (v.herkunft.weg === 'fern' && kennung !== v.herkunft.app) {
                const g = this.o.gegenstelle.name;
                this.lehneAb(v, 'zugang', `${g} ${kennung} über den Fernzugang einer anderen ${g}`);
            } else {
                await this.hallo(v, hallo);
            }
        } else if (gelesen.nachricht.t === 'koppeln') {
            if (v.herkunft.weg === 'fern') {
                this.lehneAb(v, 'zugang', 'Koppeln geht nur im Heimnetz');
            } else {
                this.koppeln(v, gelesen.nachricht as unknown as K);
            }
        } else if (this.o.weitere && Object.hasOwn(this.o.weitere, gelesen.nachricht.t)) {
            if (v.herkunft.weg === 'fern') {
                this.lehneAb(v, 'zugang', `${gelesen.nachricht.t} geht nur im Heimnetz`);
            } else {
                this.o.weitere[gelesen.nachricht.t](v, gelesen.nachricht);
            }
        } else {
            this.lehneAb(v, 'ungueltig', `${gelesen.nachricht.t} vor der Anmeldung`);
        }
    }

    private async hallo(v: Verbindung, hallo: H): Promise<void> {
        const kennung = this.o.ziel.kennung(hallo);
        const { name, genitiv } = this.o.gegenstelle;
        const ergebnis = await this.o.ziel.pruefeZugang(kennung, hallo.zugang);
        if (!v.offen) {
            return;
        }
        // Nicht 4001 und kein Fehlversuch: Die Gegenstelle behält ihre Kopplung und versucht es nach ihrem Takt wieder.
        // Gewarnt hat die Ablage schon, einmal je Gegenstelle.
        if (ergebnis === 'beschaedigt') {
            v.sendeFehler('intern');
            v.schliesse(SCHLIESSCODE.intern, 'Objekt beschädigt');
            this.o.log.debug(`Anmeldung von ${v.herkunft.adresse} abgewiesen: Objekt ${genitiv} ${kennung} beschädigt`);
            return;
        }
        if (ergebnis !== 'ok') {
            this.lehneAb(
                v,
                'zugang',
                ergebnis === 'unbekannt' ? `${name} ${kennung} unbekannt` : `Zugang ${genitiv} ${kennung} falsch`,
            );
            return;
        }
        v.fristErfuellt();
        await this.o.ziel.angemeldet(v, hallo);
    }

    private koppeln(v: Verbindung, koppeln: K): void {
        if (!this.o.kopplung.melde(koppeln.geheimnis, { verbindung: v, nachricht: koppeln, version: koppeln.v })) {
            this.lehneAb(v, 'zugang', 'Einmalgeheimnis falsch, verbraucht oder abgelaufen');
            return;
        }
        v.fristErfuellt();
        this.o.log.info(`Kopplungsanfrage von ${v.herkunft.adresse}, wartet auf Bestätigung im Admin`);
    }

    // Beim Zugang bekommt die Gegenstelle keinen Grund, damit sie nicht erfährt, ob es ihre Kennung gibt.
    private lehneAb(v: Verbindung, code: 'zugang' | 'ungueltig', grund: string): void {
        v.sendeFehler(code, code === 'ungueltig' ? { text: grund } : {});
        v.schliesse(SCHLIESSCODE[code], code);
        this.o.log.warn(`Anmeldung von ${v.herkunft.adresse} abgelehnt: ${grund}`);
        this.o.fehlversuch(v.herkunft.adresse);
    }
}
