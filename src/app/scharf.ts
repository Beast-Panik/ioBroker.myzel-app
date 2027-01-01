import type { Protokoll } from '../basis/grenzen';

// Anwesend oder Abwesend: ob der Alarm scharf ist. Ein Tipp in der App oder ein Skript stellt es (alarm.scharf), ein Skript
// wertet es aus und löst den Alarm aus. alarm.abwesend stellt dasselbe wie ein Tipp in der App, also mit Zeit zum Gehen,
// etwa für Displays.

// Ab dieser Protokollversion bekommt die App den Stand
export const SCHARF_SEIT = 15;

// So lange Zeit zum Gehen hat, wer in der App oder über alarm.abwesend auf „Abwesend“ stellt
export const GEHEN_MS = 60_000;

export interface Scharfablage {
    lies(): Promise<{ an: boolean; ab: number }>;
    // ab: ab wann es gilt, 0 bei Anwesend. Es muss vor dem Einschalten dastehen, sonst löste ein Skript in der Zeit zum
    // Gehen aus.
    schreibe(an: boolean, ab: number): Promise<void>;
}

export class Scharf {
    private an = false;
    private ab = 0;
    private ablauf: Promise<void> = Promise.resolve();

    public constructor(
        private readonly o: { ablage: Scharfablage; log: Protokoll; melde: () => void; gehenMs?: number },
    ) {}

    // Bleibt auch über einen Neustart des Adapters
    public async starte(): Promise<void> {
        const { an, ab } = await this.o.ablage.lies();
        this.an = an;
        this.ab = an ? ab : 0;
    }

    // noch: Millisekunden bis dahin, damit die Uhr des Handys keine Rolle spielt
    public nachricht(jetzt = Date.now()): object {
        return this.an ? { an: true, ab: this.ab, noch: Math.max(0, this.ab - jetzt) } : { an: false };
    }

    // Über alarm.scharf stellt ein Skript erst um, wenn niemand mehr da ist; dann gilt es gleich
    public setze(an: boolean, wer: string, mitGehzeit = false): void {
        if (an !== this.an) {
            this.an = an;
            this.ab = an ? Date.now() + (mitGehzeit ? (this.o.gehenMs ?? GEHEN_MS) : 0) : 0;
            this.o.log.info(`Alarm ${an ? 'scharf' : 'nicht mehr scharf'}, gestellt von ${wer}`);
            this.o.melde();
        }
        const { ab } = this;
        this.ablauf = this.ablauf
            .then(() => this.o.ablage.schreibe(an, ab))
            .catch((fehler: Error) => this.o.log.error(`Alarm scharf: ${fehler.message}`));
    }
}
