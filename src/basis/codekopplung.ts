// Kopplung mit Code, für Geräte ohne Kamera: Beide Seiten tauschen Zufallszahlen aus, das Gerät mit Zusage vorab. Daraus
// und aus dem Fingerabdruck, den das Gerät im TLS-Handschlag gesehen hat, ergibt sich ein sechsstelliger Code. Das Gerät
// zeigt ihn, im Admin wird er eingegeben. Sitzt jemand dazwischen, sieht das Gerät einen anderen Fingerabdruck und damit
// einen anderen Code; vorab passend machen kann er ihn nicht, weil die Zahl des Geräts erst nach der des Adapters
// aufgedeckt wird. Er hat also eine Chance von eins zu einer Million je Anfrage, und ein Fenster nimmt nur wenige an.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { GRENZEN, type Grenzen, type Protokoll } from './grenzen';
import { SCHLIESSCODE, type Verbindung } from './kern';
import type { Nachrichtenpruefer } from './schema';

export interface CodeanfrageBasis {
    t: string;
    v: number;
    // SHA-256 der Zufallszahl, base64url
    zusage: string;
}

export interface Codeanfrage<A extends CodeanfrageBasis> {
    verbindung: Verbindung;
    nachricht: A;
    // Erst nach dem Aufdecken
    code?: string;
}

export interface CodekopplungOptionen {
    // Trennt die Codes verschiedener Adapter, etwa myzel-app/kopplung/v1
    kontext: string;
    adapterId: string;
    // Wie in zertifikat.ts, base64url
    fingerabdruck: string;
    pruefer: Nachrichtenpruefer;
    log: Protokoll;
    grenzen?: Grenzen;
}

export function kopplungscode(
    kontext: string,
    fingerabdruck: Buffer,
    nAdapter: Buffer,
    nGeraet: Buffer,
    adapterId: string,
): string {
    const h = createHash('sha256')
        .update(kontext)
        .update(Buffer.from([0]))
        .update(fingerabdruck)
        .update(nAdapter)
        .update(nGeraet)
        .update(adapterId, 'utf8')
        .digest();
    return String(h.readUInt32BE(0) % 1_000_000).padStart(6, '0');
}

/** Angenommen wird nur, solange im Admin das Fenster dafür offen ist, und je Fenster höchstens codeAnfragen. */
export class Codekopplung<A extends CodeanfrageBasis> {
    private fenster?: { gueltigBis: number; ablauf: NodeJS.Timeout; angenommen: number };
    private readonly anfragen = new Set<Codeanfrage<A>>();
    private readonly grenzen: Grenzen;

    public constructor(private readonly o: CodekopplungOptionen) {
        this.grenzen = o.grenzen ?? GRENZEN;
    }

    public oeffne(): { gueltigBis: number } {
        this.schliesse();
        const ablauf = setTimeout(() => this.schliesse(), this.grenzen.einmalMs);
        ablauf.unref();
        const gueltigBis = Date.now() + this.grenzen.einmalMs;
        this.fenster = { gueltigBis, ablauf, angenommen: 0 };
        return { gueltigBis };
    }

    public schliesse(): void {
        clearTimeout(this.fenster?.ablauf);
        this.fenster = undefined;
        this.verwirf('abgelaufen');
    }

    public get offen(): boolean {
        return this.fenster !== undefined;
    }

    // Das Fenster nimmt keine weitere Anfrage mehr an
    public get voll(): boolean {
        return (this.fenster?.angenommen ?? 0) >= this.grenzen.codeAnfragen;
    }

    // Geräte, die gerade ihren Code zeigen
    public wartende(): Codeanfrage<A>[] {
        return [...this.anfragen].filter(a => a.code && a.verbindung.offen);
    }

    // Die erste Nachricht, schon gegen das Schema geprüft (weitere in anmeldung.ts)
    public nimm(v: Verbindung, nachricht: A): void {
        if (!this.fenster) {
            // Kein Fehlversuch: Das Gerät fragt wieder, bis jemand das Fenster öffnet
            v.sendeFehler('aus');
            v.schliesse(SCHLIESSCODE.abgelehnt, 'aus');
            return;
        }
        if (this.voll) {
            v.sendeFehler('zuviel');
            v.schliesse(SCHLIESSCODE.zuviel, 'zu viele Kopplungsanfragen');
            this.o.log.warn(`Kopplungsanfrage von ${v.herkunft.adresse} abgewiesen: zu viele in diesem Fenster`);
            return;
        }
        // Schon hier gezählt: Wer dazwischensitzt, kennt den Code des Adapters mit der nächsten Nachricht und könnte sonst
        // beliebig oft abbrechen und neu fragen, bis er passt.
        this.fenster.angenommen++;
        const nAdapter = randomBytes(16);
        const anfrage: Codeanfrage<A> = { verbindung: v, nachricht };
        this.anfragen.add(anfrage);
        v.beiTrennung(() => this.anfragen.delete(anfrage));
        v.empfaenger = text => this.aufdecken(anfrage, nAdapter, text);
        v.sende({ t: 'kopplung', adapter: this.o.adapterId, n: nAdapter.toString('base64url') });
    }

    // Eingabe im Admin; Leerzeichen sind erlaubt, weil das Gerät den Code in Dreiergruppen zeigt. Passt der Code, ist das
    // Fenster zu und die Anfrage gehört dem Aufrufer.
    public pruefe(eingabe: string): Codeanfrage<A> | undefined {
        const code = eingabe.replace(/\s+/g, '');
        const passend = /^\d{6}$/.test(code)
            ? this.wartende().filter(a => timingSafeEqual(Buffer.from(code), Buffer.from(a.code!)))
            : [];
        if (passend.length !== 1) {
            this.o.log.warn('Kopplung mit Code: falscher Code eingegeben');
            return undefined;
        }
        this.anfragen.delete(passend[0]);
        clearTimeout(this.fenster?.ablauf);
        this.fenster = undefined;
        this.verwirf('abgelehnt');
        return passend[0];
    }

    private verwirf(code: 'abgelaufen' | 'abgelehnt'): void {
        for (const { verbindung } of this.anfragen) {
            verbindung.sendeFehler(code);
            verbindung.schliesse(SCHLIESSCODE[code], code);
        }
        this.anfragen.clear();
    }

    private aufdecken(anfrage: Codeanfrage<A>, nAdapter: Buffer, text: string | undefined): void {
        const v = anfrage.verbindung;
        const ablehnen = (grund: string): void => {
            this.anfragen.delete(anfrage);
            v.sendeFehler('ungueltig', { text: grund });
            v.schliesse(SCHLIESSCODE.ungueltig, 'ungueltig');
            this.o.log.warn(`Kopplungsanfrage von ${v.herkunft.adresse} abgewiesen: ${grund}`);
        };
        if (anfrage.code) {
            ablehnen('weitere Nachricht vor Abschluss der Kopplung');
            return;
        }
        const gelesen = this.o.pruefer.lies(text, Date.now());
        if (gelesen.art !== 'nachricht' || gelesen.nachricht.t !== 'aufdecken') {
            ablehnen(gelesen.art === 'ungueltig' ? gelesen.grund : 'aufdecken erwartet');
            return;
        }
        const nGeraet = Buffer.from(gelesen.nachricht.n as string, 'base64url');
        const zusage = createHash('sha256').update(nGeraet).digest();
        if (!timingSafeEqual(zusage, Buffer.from(anfrage.nachricht.zusage, 'base64url'))) {
            ablehnen('Zahl passt nicht zur Zusage');
            return;
        }
        const fingerabdruck = Buffer.from(this.o.fingerabdruck, 'base64url');
        anfrage.code = kopplungscode(this.o.kontext, fingerabdruck, nAdapter, nGeraet, this.o.adapterId);
        v.fristErfuellt();
        this.o.log.info(`Kopplungsanfrage von ${v.herkunft.adresse}, wartet auf den Code im Admin`);
    }
}
