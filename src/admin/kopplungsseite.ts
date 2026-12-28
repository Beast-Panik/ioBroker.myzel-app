import { randomUUID } from 'node:crypto';
import type { Kopplungsanfrage } from '../app/anmeldetypen';
import { qrInhalt } from '../app/kopplungslink';
import { type Ablehnung, nachricht, profilliste, seitenadresse } from './eintraege';
import type { Betrieb } from './geraete';
import { qrPfad } from './qr';

// Über sendTo von der Seite im Dialog „App koppeln“ (admin/koppeln.html)
export const KOPPLUNGSBEFEHLE: readonly string[] = ['kopplungsstand', 'kopplungsantwort', 'kopplungNeu'];

// Zeitgeber feuern um Bruchteile zu früh; der Ablauf soll trotzdem nicht als Trennung gelten.
const UHRFEHLER_MS = 5;

// abgelaufen: niemand hat gescannt oder niemand hat entschieden; getrennt: das Handy ging vor der Entscheidung weg
export type Kopplungsende = 'abgelaufen' | 'getrennt' | 'abgelehnt' | 'keineAdresse';

export type Kopplungsstand = { sprache: string; jetzt: number } & (
    | { art: 'code'; nummer: number; gueltigBis: number; qr?: { groesse: number; pfad: string } }
    | {
          art: 'anfrage';
          nummer: number;
          name: string;
          adresse: string;
          android: string;
          appVersion: string;
          profile: ReturnType<typeof profilliste>;
      }
    | { art: 'gekoppelt'; name: string; profil: string }
    | { art: Kopplungsende }
);

type Schritt =
    | { art: 'code'; gueltigBis: number; qr: { groesse: number; pfad: string } }
    | { art: 'anfrage'; anfrage: Kopplungsanfrage; gueltigBis: number }
    | { art: 'gekoppelt'; name: string; profil: string }
    | { art: Kopplungsende };

interface Vorgang {
    id: string;
    betrieb: Betrieb;
    // Zählt die Codes: Eine Antwort gilt nur für die Anfrage, die auf der Seite steht.
    nummer: number;
    schritt: Schritt;
    gekoppelt: boolean;
    // Das Ja ist unterwegs; ein zweiter Klick darf es nicht überholen
    nimmtAn: boolean;
}

/**
 * Der Ablauf im Dialog „App koppeln“: Der QR-Code steht, bis sich ein Handy damit meldet, dann folgt von selbst die
 * Rückfrage. Ein Formular des Gerätemanagers kann das nicht, es schließt nur auf einen Klick. Gekoppelt wird weiter
 * nur nach dem Ja im Admin. Es gibt einen Vorgang zur Zeit, wie es einen gültigen Schlüssel zur Zeit gibt.
 */
export class Kopplungsseite {
    private vorgang?: Vorgang;

    public constructor(private readonly o: { namespace: string }) {}

    /** Beginnt einen Vorgang und liefert seine ID und die Adresse der Seite dazu */
    public beginne(betrieb: Betrieb): { id: string; url: string } {
        const vorgang: Vorgang = {
            id: randomUUID(),
            betrieb,
            nummer: 0,
            schritt: { art: 'abgelaufen' },
            gekoppelt: false,
            nimmtAn: false,
        };
        this.vorgang = vorgang;
        this.neuerCode(vorgang);
        // Von der Wurzel aus, wie die Verbindung der Seite: Der Gerätemanager läuft auch als eigene Seite des Admins.
        const url = `/${seitenadresse(this.o.namespace, 'koppeln.html')}&vorgang=${vorgang.id}`;
        return { id: vorgang.id, url };
    }

    /** Der Dialog ist zu: Code und offene Anfrage gelten nicht mehr. Wahr, wenn eine App dazugekommen ist. */
    public beende(id: string): boolean {
        const v = this.vorgang;
        if (v?.id !== id) {
            return false;
        }
        this.vorgang = undefined;
        if (v.schritt.art === 'anfrage') {
            v.betrieb.kopplung.ablehnen(v.schritt.anfrage);
        }
        v.betrieb.kopplung.brichAb();
        return v.gekoppelt;
    }

    public async beantworte(befehl: string, roh: unknown): Promise<unknown> {
        const n = nachricht(roh);
        const v = this.vorgang;
        if (!v || n.vorgang !== v.id) {
            return { fehler: 'weg' } satisfies Ablehnung;
        }
        if (befehl === 'kopplungNeu') {
            // Ein zweiter Klick soll weder den Code ersetzen, der schon steht, noch eine Anfrage wegwerfen.
            if (this.schritt(v).art !== 'code' && this.schritt(v).art !== 'anfrage') {
                this.neuerCode(v);
            }
        } else if (befehl === 'kopplungsantwort') {
            await this.antworte(v, n);
        }
        return this.stand(v, n.code);
    }

    private neuerCode(v: Vorgang): void {
        const b = v.betrieb;
        const adressen = b.adressen();
        if (adressen.length === 0) {
            v.schritt = { art: 'keineAdresse' };
            return;
        }
        const { geheimnis, gueltigBis } = b.kopplung.starte();
        const link = qrInhalt({ adapterId: b.adapterId, fingerabdruck: b.fingerabdruck, geheimnis, adressen });
        const nummer = ++v.nummer;
        v.schritt = { art: 'code', gueltigBis, qr: qrPfad(link) };
        // Endet spätestens mit dem Schlüssel; die Frist hier greift nur, falls dessen Ablauf ausbliebe.
        void b.kopplung.warte(gueltigBis - Date.now() + 1000).then(anfrage => {
            if (v.nummer === nummer && v.schritt.art === 'code') {
                v.schritt = anfrage ? { art: 'anfrage', anfrage, gueltigBis } : { art: 'abgelaufen' };
            }
        });
    }

    // Trennt sich das Handy, während die Rückfrage steht, gibt es nichts mehr zu entscheiden.
    private schritt(v: Vorgang): Schritt {
        if (v.schritt.art === 'anfrage' && !v.nimmtAn && !v.schritt.anfrage.verbindung.offen) {
            v.schritt = { art: Date.now() >= v.schritt.gueltigBis - UHRFEHLER_MS ? 'abgelaufen' : 'getrennt' };
        }
        return v.schritt;
    }

    private async antworte(v: Vorgang, n: Record<string, unknown>): Promise<void> {
        const schritt = this.schritt(v);
        if (schritt.art !== 'anfrage' || n.nummer !== v.nummer || v.nimmtAn) {
            return;
        }
        const { anfrage } = schritt;
        if (n.ja !== true) {
            v.betrieb.kopplung.ablehnen(anfrage);
            v.schritt = { art: 'abgelehnt' };
            return;
        }
        // Nur ein Profil, das es gibt; sonst keins
        const profil = typeof n.profil === 'string' ? v.betrieb.katalog.profil(n.profil) : undefined;
        v.nimmtAn = true;
        try {
            const appId = await v.betrieb.dienst.kopplungAnnehmen(anfrage, profil ? (n.profil as string) : '');
            v.gekoppelt ||= appId !== undefined;
            v.schritt = appId
                ? { art: 'gekoppelt', name: anfrage.nachricht.name, profil: profil?.name ?? '' }
                : { art: 'getrennt' };
        } finally {
            v.nimmtAn = false;
        }
    }

    // code: die Nummer des Codes, den die Seite schon zeigt. Der Link mit dem Geheimnis geht so nur einmal hinaus.
    private stand(v: Vorgang, code: unknown): Kopplungsstand {
        const { katalog } = v.betrieb;
        const kopf = { sprache: katalog.sprache, jetzt: Date.now() };
        const s = this.schritt(v);
        switch (s.art) {
            case 'code':
                return {
                    ...kopf,
                    art: 'code',
                    nummer: v.nummer,
                    gueltigBis: s.gueltigBis,
                    ...(code !== v.nummer && { qr: s.qr }),
                };
            case 'anfrage': {
                const { name, geraet } = s.anfrage.nachricht;
                return {
                    ...kopf,
                    art: 'anfrage',
                    nummer: v.nummer,
                    name,
                    // Hat jemand anderes den QR-Code abfotografiert, fällt es hier auf, nicht erst danach.
                    adresse: s.anfrage.verbindung.herkunft.adresse,
                    android: geraet.android,
                    appVersion: geraet.appVersion,
                    profile: profilliste(katalog),
                };
            }
            default:
                return { ...kopf, ...s };
        }
    }
}
