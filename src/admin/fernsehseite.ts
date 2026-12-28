import { randomUUID } from 'node:crypto';
import { type Ablehnung, nachricht, profilliste, seitenadresse } from './eintraege';
import type { Betrieb } from './geraete';

// Über sendTo von der Seite im Dialog „Fernseher koppeln“ (admin/fernseher.html)
export const FERNSEHBEFEHLE: readonly string[] = ['fernsehstand', 'fernsehcode', 'fernsehNeu'];

export type Fernsehstand = { sprache: string; jetzt: number } & (
    | {
          art: 'offen';
          gueltigBis: number;
          // Zum Eintippen am Fernseher, falls er ioBroker nicht selbst findet
          adressen: string[];
          // Fernseher, die gerade einen Code zeigen
          wartende: { name: string; adresse: string }[];
          // Weitere nimmt dieses Fenster nicht an
          voll: boolean;
          // Der eben eingegebene Code passt zu keinem
          falsch?: true;
          profile: ReturnType<typeof profilliste>;
      }
    | { art: 'gekoppelt'; name: string; profil: string }
    | { art: 'abgelaufen' | 'getrennt' }
);

interface Vorgang {
    id: string;
    betrieb: Betrieb;
    gueltigBis: number;
    ergebnis?: { art: 'gekoppelt'; name: string; profil: string } | { art: 'getrennt' };
    // Der Code stimmte, das Ergebnis ist unterwegs
    nimmtAn: boolean;
}

/**
 * Der Ablauf im Dialog „Fernseher koppeln“ (KONZEPT-TV.md, Abschnitt 6). Nur solange er offen ist, nimmt der Adapter
 * Anfragen von Fernsehern an; gekoppelt wird erst mit dem Code, den der Fernseher zeigt.
 */
export class Fernsehseite {
    private vorgang?: Vorgang;

    public constructor(private readonly o: { namespace: string }) {}

    public beginne(betrieb: Betrieb): { id: string; url: string } {
        const { gueltigBis } = betrieb.codekopplung.oeffne();
        const v: Vorgang = { id: randomUUID(), betrieb, gueltigBis, nimmtAn: false };
        this.vorgang = v;
        return { id: v.id, url: `/${seitenadresse(this.o.namespace, 'fernseher.html')}&vorgang=${v.id}` };
    }

    /** Der Dialog ist zu. Wahr, wenn ein Fernseher dazugekommen ist. */
    public beende(id: string): boolean {
        const v = this.vorgang;
        if (v?.id !== id) {
            return false;
        }
        this.vorgang = undefined;
        v.betrieb.codekopplung.schliesse();
        return v.ergebnis?.art === 'gekoppelt';
    }

    public async beantworte(befehl: string, roh: unknown): Promise<unknown> {
        const n = nachricht(roh);
        const v = this.vorgang;
        if (!v || n.vorgang !== v.id) {
            return { fehler: 'weg' } satisfies Ablehnung;
        }
        let falsch = false;
        if (befehl === 'fernsehNeu' && !v.nimmtAn && v.ergebnis?.art !== 'gekoppelt') {
            v.ergebnis = undefined;
            v.gueltigBis = v.betrieb.codekopplung.oeffne().gueltigBis;
        } else if (befehl === 'fernsehcode' && !v.nimmtAn && !v.ergebnis && v.betrieb.codekopplung.offen) {
            falsch = !(await this.kopple(v, n));
        }
        return this.stand(v, falsch);
    }

    private async kopple(v: Vorgang, n: Record<string, unknown>): Promise<boolean> {
        const anfrage = v.betrieb.codekopplung.pruefe(typeof n.code === 'string' ? n.code : '');
        if (!anfrage) {
            return false;
        }
        // Nur ein Profil, das es gibt; sonst keins
        const profil = typeof n.profil === 'string' ? v.betrieb.katalog.profil(n.profil) : undefined;
        v.nimmtAn = true;
        try {
            await v.betrieb.dienst.fernseherAnnehmen(anfrage, profil ? (n.profil as string) : '');
            v.ergebnis = { art: 'gekoppelt', name: anfrage.nachricht.name, profil: profil?.name ?? '' };
        } catch (fehler) {
            v.ergebnis = { art: 'getrennt' };
            anfrage.verbindung.trenne();
            throw fehler;
        } finally {
            v.nimmtAn = false;
        }
        return true;
    }

    private stand(v: Vorgang, falsch: boolean): Fernsehstand {
        const { katalog, codekopplung, adressen } = v.betrieb;
        const kopf = { sprache: katalog.sprache, jetzt: Date.now() };
        if (v.ergebnis) {
            return { ...kopf, ...v.ergebnis };
        }
        if (!codekopplung.offen && !v.nimmtAn) {
            return { ...kopf, art: 'abgelaufen' };
        }
        return {
            ...kopf,
            art: 'offen',
            gueltigBis: v.gueltigBis,
            adressen: adressen(),
            wartende: codekopplung
                .wartende()
                .map(a => ({ name: a.nachricht.name, adresse: a.verbindung.herkunft.adresse })),
            voll: codekopplung.voll,
            ...(falsch && { falsch: true as const }),
            profile: profilliste(katalog),
        };
    }
}
