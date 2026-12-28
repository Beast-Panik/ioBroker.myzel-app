import type { KoppelnBasis } from './anmeldung';
import { GRENZEN, type Grenzen } from './grenzen';
import { SCHLIESSCODE, type Verbindung } from './kern';
import { neuesGeheimnis, passtZuHash, sha256 } from './kodierung';

export interface Kopplungsanfrage<K extends KoppelnBasis> {
    verbindung: Verbindung;
    // Die ganze Nachricht koppeln, geprüft gegen das Schema des Adapters
    nachricht: K;
    // Protokollversion aus koppeln; in ihr geht es nach der Kopplung weiter
    version: number;
}

interface Einmalschluessel {
    hash: Buffer;
    benutzt: boolean;
    ablauf: NodeJS.Timeout;
}

export class Kopplung<K extends KoppelnBasis> {
    private schluessel?: Einmalschluessel;
    private anfrage?: Kopplungsanfrage<K>;
    private wartender?: (anfrage: Kopplungsanfrage<K> | undefined) => void;

    public constructor(private readonly grenzen: Grenzen = GRENZEN) {}

    public starte(): { geheimnis: string; gueltigBis: number } {
        this.brichAb();
        const geheimnis = neuesGeheimnis();
        const ablauf = setTimeout(() => this.brichAb(), this.grenzen.einmalMs);
        ablauf.unref();
        this.schluessel = { hash: sha256(geheimnis), benutzt: false, ablauf };
        return { geheimnis, gueltigBis: Date.now() + this.grenzen.einmalMs };
    }

    // Falsche Geheimnisse machen den Schlüssel nicht ungültig: 128 Bit errät niemand, ein Zähler ließe nur jeden im
    // Heimnetz die Kopplung verhindern. Gezählt wird je Adresse in der Sperrliste.
    public melde(geheimnis: string, anfrage: Kopplungsanfrage<K>): boolean {
        const s = this.schluessel;
        if (!s || s.benutzt || !passtZuHash(geheimnis, s.hash)) {
            return false;
        }
        s.benutzt = true;
        this.anfrage = anfrage;
        anfrage.verbindung.beiTrennung(() => {
            if (this.anfrage === anfrage) {
                this.anfrage = undefined;
            }
        });
        this.wecke(anfrage);
        return true;
    }

    public warte(fristMs: number): Promise<Kopplungsanfrage<K> | undefined> {
        if (this.anfrage?.verbindung.offen) {
            return Promise.resolve(this.anfrage);
        }
        this.wecke(undefined);
        return new Promise(resolve => {
            const frist = setTimeout(() => this.wecke(undefined), fristMs);
            this.wartender = anfrage => {
                clearTimeout(frist);
                resolve(anfrage);
            };
        });
    }

    public abschliessen(anfrage: Kopplungsanfrage<K>): boolean {
        if (this.anfrage !== anfrage || !anfrage.verbindung.offen) {
            return false;
        }
        this.anfrage = undefined;
        this.loescheSchluessel();
        return true;
    }

    public ablehnen(anfrage: Kopplungsanfrage<K>): void {
        if (this.anfrage !== anfrage) {
            return;
        }
        this.anfrage = undefined;
        this.loescheSchluessel();
        anfrage.verbindung.sendeFehler('abgelehnt');
        anfrage.verbindung.schliesse(SCHLIESSCODE.abgelehnt, 'abgelehnt');
    }

    public brichAb(): void {
        this.loescheSchluessel();
        const anfrage = this.anfrage;
        this.anfrage = undefined;
        if (anfrage) {
            anfrage.verbindung.sendeFehler('abgelaufen');
            anfrage.verbindung.schliesse(SCHLIESSCODE.abgelaufen, 'abgelaufen');
        }
        this.wecke(undefined);
    }

    private loescheSchluessel(): void {
        if (this.schluessel) {
            clearTimeout(this.schluessel.ablauf);
            this.schluessel = undefined;
        }
    }

    private wecke(anfrage: Kopplungsanfrage<K> | undefined): void {
        const wartender = this.wartender;
        this.wartender = undefined;
        wartender?.(anfrage);
    }
}
