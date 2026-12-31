import {
    type Grundriss,
    type Grundrissablage,
    type Plan,
    alsGrundriss,
    gedreht,
    planAusDatei,
    platz,
    raumzuordnung,
} from '../app/grundriss';
import type { Katalog } from '../app/katalog';
import type { Protokoll } from '../basis/grenzen';
import { type Ablehnung, nachricht, raeumeFuerSeiten, seitenadresse } from './eintraege';

// Über sendTo von der Seite im Reiter „Grundriss“ der Instanzeinstellungen (admin/grundriss.html)
export const GRUNDRISSBEFEHLE: readonly string[] = [
    'grundrissseite',
    'grundrissstand',
    'ladeGrundriss',
    'stelleGrundriss',
    'dreheGrundriss',
    'loescheGrundriss',
];

export interface Grundrissstand {
    sprache: string;
    plan?: Plan;
    raeume: { id: string; name: string }[];
    profile: { id: string; name: string; sieht: boolean }[];
    // Raum im Plan zu Raum in ioBroker, auch geraten
    zuordnung: Record<string, string>;
    // Namen aus dem Reiter „Alarm“ mit „raum:<id>“, „tuer:<id>“ oder leer
    stellen: { name: string; platz: string }[];
}

/**
 * Hochladen, zuordnen und löschen des Grundrisses. Jede Änderung gilt sofort; verbundene Apps bekommen ihn gleich.
 */
export class Grundrissseite {
    public constructor(
        private readonly o: {
            namespace: string;
            katalog: () => Katalog | undefined;
            ablage: Grundrissablage;
            // Namen der Melder im Reiter „Alarm“, jeder einmal
            stellen: () => string[];
            geaendert: (g: Grundriss | undefined) => void;
            log: Protokoll;
        },
    ) {}

    public async beantworte(befehl: string, roh: unknown): Promise<unknown> {
        if (befehl === 'grundrissseite') {
            return seitenadresse(this.o.namespace, 'grundriss.html');
        }
        const katalog = this.o.katalog();
        if (!katalog) {
            return { fehler: 'nichtBereit' } satisfies Ablehnung;
        }
        const n = nachricht(roh);
        const gelesen = alsGrundriss(await this.o.ablage.lies());
        const bisher = Array.isArray(gelesen) ? undefined : gelesen;
        switch (befehl) {
            case 'grundrissstand':
                return this.stand(katalog, bisher);
            case 'ladeGrundriss': {
                const plan = planAusDatei(n.datei);
                if (Array.isArray(plan)) {
                    return { fehler: 'ungueltig', einzelheiten: plan } satisfies Ablehnung;
                }
                // Eine neue Fassung behält, was zugeordnet war
                return this.speichere(katalog, {
                    plan,
                    raeume: bisher?.raeume ?? {},
                    stellen: bisher?.stellen ?? {},
                    profile: bisher?.profile ?? katalog.alleProfile().map(([id]) => id),
                    drehung: bisher?.drehung ?? 0,
                });
            }
            case 'stelleGrundriss': {
                if (!bisher) {
                    return { fehler: 'weg' } satisfies Ablehnung;
                }
                const neu = alsGrundriss({
                    plan: bisher.plan,
                    raeume: { ...bisher.raeume, ...nachricht(n.raeume) },
                    stellen: { ...bisher.stellen, ...nachricht(n.stellen) },
                    profile: n.profile ?? bisher.profile,
                    drehung: bisher.drehung,
                });
                return Array.isArray(neu)
                    ? ({ fehler: 'ungueltig', einzelheiten: neu } satisfies Ablehnung)
                    : this.speichere(katalog, neu);
            }
            // Eine Vierteldrehung im Uhrzeigersinn weiter
            case 'dreheGrundriss':
                return bisher
                    ? this.speichere(katalog, { ...bisher, drehung: (bisher.drehung + 1) % 4 })
                    : ({ fehler: 'weg' } satisfies Ablehnung);
            case 'loescheGrundriss':
                return this.speichere(katalog, undefined);
            default:
                return undefined;
        }
    }

    private async speichere(katalog: Katalog, g: Grundriss | undefined): Promise<unknown> {
        await this.o.ablage.schreibe(g);
        this.o.log.info(g ? 'Grundriss gespeichert' : 'Grundriss gelöscht');
        this.o.geaendert(g);
        return { id: '', stand: this.stand(katalog, g) };
    }

    private stand(katalog: Katalog, g: Grundriss | undefined): Grundrissstand {
        const alsText = (name: string): string => {
            const p = g && platz(g, name, katalog);
            return !p ? '' : 'raum' in p ? `raum:${p.raum}` : `tuer:${p.tuer}`;
        };
        return {
            sprache: katalog.sprache,
            ...(g && { plan: gedreht(g) }),
            raeume: raeumeFuerSeiten(katalog),
            profile: katalog
                .alleProfile()
                .map(([id, p]) => ({ id, name: p.name, sieht: g?.profile.includes(id) === true })),
            zuordnung: g ? Object.fromEntries(raumzuordnung(g, katalog)) : {},
            stellen: this.o.stellen().map(name => ({ name, platz: alsText(name) })),
        };
    }
}
