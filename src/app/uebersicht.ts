import type { Protokoll } from '../basis/grenzen';

// Name zuerst, dann ID, wie in den Auswahllisten von admin/blockly.js
export interface Uebersicht {
    apps: [string, string][];
    zonen: [string, string][];
}

export interface UebersichtOptionen {
    lies: () => Promise<Uebersicht>;
    schreibe: (json: string) => Promise<unknown>;
    log: Protokoll;
    warteMs?: number;
}

/**
 * Namen der Apps und Zonen für die Blockly-Blöcke, als JSON in info.uebersicht: Der Skript-Editor kann keine Objekte
 * auflisten. Nur Namen und IDs, nie Koordinaten.
 */
export class Uebersichtspflege {
    private warten?: NodeJS.Timeout;
    private stand = '';
    // Nacheinander, sonst könnte ein langsames Lesen einen neueren Stand überschreiben
    private reihe: Promise<void> = Promise.resolve();
    private beendet = false;

    public constructor(private readonly o: UebersichtOptionen) {}

    // Eine Kopplung ändert das Objekt der App mehrmals kurz nacheinander
    public geaendert(): void {
        if (this.beendet || this.warten) {
            return;
        }
        this.warten = setTimeout(() => {
            this.warten = undefined;
            void this.aktualisiere();
        }, this.o.warteMs ?? 1000);
    }

    public aktualisiere(): Promise<void> {
        this.reihe = this.reihe
            .then(async () => {
                const json = JSON.stringify(await this.o.lies());
                if (!this.beendet && json !== this.stand) {
                    await this.o.schreibe(json);
                    this.stand = json;
                }
            })
            .catch((fehler: Error) => this.o.log.warn(`Übersicht für Blockly nicht geschrieben: ${fehler.message}`));
        return this.reihe;
    }

    public beende(): void {
        this.beendet = true;
        clearTimeout(this.warten);
    }
}
