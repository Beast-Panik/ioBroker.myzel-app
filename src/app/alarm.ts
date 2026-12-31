import { isDeepStrictEqual } from 'node:util';
import { erstellePruefer } from '../basis/schema';
import anApp from '../../protokoll/v1/adapter-an-app.schema.json';
import gemeinsam from '../../protokoll/v1/gemeinsam.schema.json';
import type { Protokoll } from '../basis/grenzen';
import { wertart } from './rechte';
import { type Abostelle, type Empfaenger, type Zustandsquelle, alsZustand } from './werte';

// Der Alarm: Ein Skript löst ihn aus (alarm.aktiv), die Apps zeigen die Alarmkarte, bis jemand Entwarnung gibt.

// Ab dieser Protokollversion bekommt die App den Alarm
export const ALARM_SEIT = 13;

// So weit zurück darf ein Skript mit alarm.seit sagen, wann es losging
const RUECKDATIEREN_MS = 10 * 60_000;

export interface Melder {
    // Name auf der Alarmkarte; Melder mit gleichem Namen zählen zusammen
    ort: string;
    id: string;
}

export interface Alarmstelle {
    name: string;
    art: 'bewegung' | 'offen';
    jetzt: boolean;
    // jetzt: seit wann, sonst bis wann zuletzt; fehlt, solange der Melder noch nichts gemeldet hat
    zeit?: number;
}

// Eine Meldung seit Beginn; bis fehlt, solange sie andauert
export interface Alarmmeldung {
    nr: number;
    name: string;
    art: Alarmstelle['art'];
    von: number;
    bis?: number;
}

export interface Alarmstand {
    seit: number;
    stellen: Alarmstelle[];
    // Der Reihe nach, das Neueste zuletzt
    verlauf: Alarmmeldung[];
}

export interface Alarmeinstellung {
    melder: unknown;
    // IDs der Profile, deren Apps den Alarm sehen und Entwarnung geben dürfen
    profile: unknown;
}

export interface Alarmablage {
    lies(): Promise<{ aktiv: boolean; seit: number; verlauf?: unknown }>;
    schreibe(aktiv: boolean, seit: number): Promise<void>;
    // Bleibt nach der Entwarnung bis zum nächsten Alarm stehen
    schreibeVerlauf(verlauf: Alarmmeldung[]): Promise<void>;
}

const pruefeMelder = erstellePruefer(
    {
        type: 'object',
        required: ['ort', 'id'],
        properties: {
            ort: { type: 'string', minLength: 1, maxLength: 60, pattern: '\\S' },
            id: { $ref: `${gemeinsam.$id}#/$defs/objektId` },
        },
    },
    [gemeinsam],
);

const pruefeVerlauf = erstellePruefer({ $ref: `${anApp.$id}#/$defs/alarm/properties/verlauf` }, [gemeinsam, anApp]);

const MELDER_BIS = 100;
const VERLAUF_BIS = 100;

// Der Melder, der den Alarm auslöste, hat ein wenig vor dem Skript gemeldet
const VORLAUF_MS = 5_000;

// Eine unbrauchbare Zeile soll die übrigen nicht aufhalten
export function liesMelder(roh: unknown, log?: Protokoll): Melder[] {
    const melder: Melder[] = [];
    for (const [i, zeile] of (Array.isArray(roh) ? roh : []).entries()) {
        const fehler = pruefeMelder(zeile);
        if (fehler.length > 0) {
            log?.warn(`Alarm, Melder in Zeile ${i + 1} übergangen: ${fehler.join('; ')}`);
        } else if (melder.length === MELDER_BIS) {
            log?.warn(`Alarm: mehr als ${MELDER_BIS} Melder, die übrigen zählen nicht`);
            break;
        } else {
            const { ort, id } = zeile as Melder;
            melder.push({ ort: ort.trim(), id });
        }
    }
    return melder;
}

export interface AlarmOptionen {
    melder: Melder[];
    profile: ReadonlySet<string>;
    ablage: Alarmablage;
    quelle: Zustandsquelle;
    stelle: Abostelle;
    log: Protokoll;
    // undefined: Entwarnung
    melde: (stand: Alarmstand | undefined) => void;
}

const wahr = (val: unknown): boolean => val === true || val === 1;

export class Alarm implements Empfaenger {
    private seit = 0;
    private readonly staende = new Map<string, { an: boolean; zeit: number } | null>();
    private readonly arten = new Map<string, Alarmstelle['art']>();
    private readonly ids: ReadonlySet<string>;
    private letzter?: Alarmstand;
    private verlauf: Alarmmeldung[] = [];
    // Erst mit den Ständen aller Melder steht fest, was zuerst kam
    private gelesen = false;
    // Schreibvorgänge und Abos in der Reihenfolge, in der Alarm und Entwarnung kamen
    private ablauf: Promise<void> = Promise.resolve();
    private vorgemerktSeit?: number;

    public constructor(private readonly o: AlarmOptionen) {
        this.ids = new Set(o.melder.map(m => m.id));
    }

    // Ein Alarm bleibt auch über einen Neustart des Adapters
    public async starte(): Promise<void> {
        for (const id of this.ids) {
            const common = await this.o.quelle.objekt(id);
            if (!common) {
                this.o.log.warn(`Alarm: Den Melder ${id} gibt es nicht`);
            }
            this.arten.set(id, common && wertart(id, common) === 'offen' ? 'offen' : 'bewegung');
        }
        const { aktiv, seit, verlauf } = await this.o.ablage.lies();
        if (aktiv) {
            const brauchbar = seit > 0 && Array.isArray(verlauf) && pruefeVerlauf(verlauf).length === 0;
            this.beginne(seit > 0 ? seit : Date.now(), brauchbar ? (verlauf as Alarmmeldung[]) : []);
            await this.ablauf;
        }
    }

    public darf(profil: string): boolean {
        return this.o.profile.has(profil);
    }

    public get stand(): Alarmstand | undefined {
        return this.letzter;
    }

    // alarm.seit aus einem Skript, vor alarm.aktiv geschrieben
    public merkeSeit(val: unknown): void {
        this.vorgemerktSeit = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : undefined;
    }

    public setze(an: boolean, wer: string): void {
        if (!an) {
            this.beende(wer);
            return;
        }
        const jetzt = Date.now();
        const v = this.vorgemerktSeit;
        this.vorgemerktSeit = undefined;
        if (this.seit > 0) {
            // Läuft schon; nur bestätigen
            this.schreibe();
            return;
        }
        this.o.log.warn(`Alarm ausgelöst von ${wer}`);
        this.beginne(v !== undefined && v <= jetzt && v > jetzt - RUECKDATIEREN_MS ? v : jetzt);
    }

    // seit: welchen Alarm die App zeigte. Hat inzwischen ein neuer begonnen, gilt ihre Entwarnung dem nicht.
    public entwarnung(seit: number, wer: string): void {
        if (this.seit > 0 && seit === this.seit) {
            this.beende(wer);
        }
    }

    public geaendert(id: string, state: ioBroker.State | null | undefined): void {
        if (this.seit > 0) {
            this.nimm(id, state);
            this.melde();
        }
    }

    private beginne(seit: number, verlauf: Alarmmeldung[] = []): void {
        this.seit = seit;
        this.verlauf = verlauf;
        this.gelesen = false;
        this.schreibe();
        this.reihe(async () => {
            if (this.seit !== seit) {
                return;
            }
            await this.o.stelle.ersetze(this, new Set(), this.ids);
            const werte = await this.o.quelle.lies([...this.ids]);
            for (const id of this.ids) {
                // Seit dem Abonnieren kann schon Neueres gekommen sein
                if (!this.staende.has(id)) {
                    this.nimm(id, werte[id]);
                }
            }
            this.gelesen = true;
            this.schreibeVerlauf();
            this.melde();
        });
        // Gleich, auch wenn ioBroker beim Lesen der Melder hängt
        this.melde();
    }

    private beende(wer: string): void {
        const lief = this.seit > 0;
        this.seit = 0;
        this.schreibe();
        if (!lief) {
            return;
        }
        this.o.log.info(`Entwarnung von ${wer}`);
        this.letzter = undefined;
        this.o.melde(undefined);
        this.reihe(async () => {
            await this.o.stelle.ersetze(this, this.ids, new Set());
            this.staende.clear();
        });
    }

    private nimm(id: string, state: ioBroker.State | null | undefined): void {
        const z = alsZustand(state, true);
        this.staende.set(id, z && z.val !== null ? { an: wahr(z.val), zeit: z.seit ?? z.ts } : null);
    }

    private melde(): void {
        if (this.seit === 0) {
            return;
        }
        const stellen = this.stellen();
        if (this.gelesen && this.fuehreFort(stellen)) {
            this.schreibeVerlauf();
        }
        const stand: Alarmstand = { seit: this.seit, stellen, verlauf: this.verlauf.map(m => ({ ...m })) };
        if (!isDeepStrictEqual(stand, this.letzter)) {
            this.letzter = stand;
            this.o.melde(stand);
        }
    }

    // true: Es kam etwas dazu oder etwas endete
    private fuehreFort(stellen: Alarmstelle[]): boolean {
        const ab = this.seit - VORLAUF_MS;
        let neu = false;
        for (const s of [...stellen].sort((a, b) => (a.zeit ?? 0) - (b.zeit ?? 0))) {
            if (s.zeit === undefined) {
                continue;
            }
            const letzte = this.verlauf.findLast(m => m.name === s.name && m.art === s.art);
            const dauertAn = letzte !== undefined && letzte.bis === undefined;
            if (s.jetzt ? dauertAn : !dauertAn && s.zeit <= (letzte?.bis ?? ab - 1)) {
                continue;
            }
            if (dauertAn) {
                letzte.bis = s.zeit;
            } else if (s.jetzt && s.art === 'offen' && s.zeit < ab) {
                // Stand schon vor dem Alarm offen
                continue;
            } else {
                this.merke(s, s.zeit);
            }
            neu = true;
        }
        return neu;
    }

    private merke(s: Alarmstelle, zeit: number): void {
        const oben = this.verlauf.at(-1);
        if (oben && oben.name === s.name && oben.art === s.art) {
            // Kam nichts dazwischen, ist es dieselbe Meldung; bei einer Tür zählt das letzte Öffnen
            if (s.art === 'offen') {
                oben.von = zeit;
            }
            if (s.jetzt) {
                delete oben.bis;
            } else {
                oben.bis = zeit;
            }
            return;
        }
        const nr = (oben?.nr ?? 0) + 1;
        this.verlauf.push({ nr, name: s.name, art: s.art, von: zeit, ...(!s.jetzt && { bis: zeit }) });
        if (this.verlauf.length > VERLAUF_BIS) {
            // Womit es begann, bleibt
            this.verlauf.splice(1, 1);
        }
    }

    private schreibeVerlauf(): void {
        const verlauf = this.verlauf.map(m => ({ ...m }));
        this.reihe(() => this.o.ablage.schreibeVerlauf(verlauf));
    }

    private stellen(): Alarmstelle[] {
        const stellen = new Map<string, Alarmstelle>();
        for (const { ort, id } of this.o.melder) {
            const art = this.arten.get(id) ?? 'bewegung';
            const schluessel = `${art}:${ort}`;
            const s = stellen.get(schluessel) ?? { name: ort, art, jetzt: false };
            stellen.set(schluessel, s);
            const z = this.staende.get(id);
            if (!z) {
                continue;
            }
            // Ein Melder, der gerade auslöst, gilt mehr als jeder, der es nicht mehr tut; sonst der neueste
            if (z.an === s.jetzt ? z.zeit > (s.zeit ?? 0) : z.an) {
                s.zeit = z.zeit;
            }
            s.jetzt ||= z.an;
        }
        return [...stellen.values()];
    }

    private schreibe(): void {
        const seit = this.seit;
        this.reihe(() => this.o.ablage.schreibe(seit > 0, seit));
    }

    private reihe(schritt: () => Promise<void>): void {
        this.ablauf = this.ablauf.then(schritt).catch((fehler: Error) => this.o.log.error(`Alarm: ${fehler.message}`));
    }
}
