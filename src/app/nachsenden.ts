import type { Protokoll } from '../basis/grenzen';
import type { Wert, Zustandsquelle } from './werte';

// Der Funkstick nimmt nur wenige Befehle an Zigbee-Gruppen in kurzer Zeit an und lehnt danach einige Sekunden alles ab
// („BUSY“). Zigbee2MQTT versucht es nicht noch einmal, der Wert ginge verloren. Bestätigt die Gruppe nicht, schreibt der
// Adapter den letzten Wert deshalb noch einmal.
const GRUPPE = /^(zigbee2mqtt\.\d+\.group_\d+)\.(state|brightness|colortemp|color)$/;
const TEILE = ['state', 'brightness', 'colortemp', 'color'];
const VERSUCHE = 5;

interface Offen {
    val: Wert;
    kommentar: string;
    seit: number;
    versuche: number;
}

interface Gruppe {
    offen: Map<string, Offen>;
    timer?: NodeJS.Timeout;
}

export class Nachsender {
    private readonly gruppen = new Map<string, Gruppe>();
    private beendet = false;

    public constructor(
        private readonly quelle: Pick<Zustandsquelle, 'lies' | 'schreibe'>,
        private readonly log: Protokoll,
        private readonly pauseMs = 2500,
    ) {}

    public async schreibe(id: string, val: Wert, kommentar: string): Promise<void> {
        const [, gruppe, teil] = GRUPPE.exec(id) ?? [];
        if (!gruppe) {
            await this.quelle.schreibe(id, val, kommentar);
            return;
        }
        // Vor dem Schreiben: Eine Wiederholung dürfte das Neue nicht mehr überholen
        const g = this.gruppen.get(gruppe) ?? { offen: new Map<string, Offen>() };
        this.gruppen.set(gruppe, g);
        this.verwirfUeberholtes(g, teil, val);
        const eintrag: Offen = { val, kommentar, seit: Date.now(), versuche: 0 };
        g.offen.set(teil, eintrag);
        this.plane(gruppe, g);
        try {
            await this.quelle.schreibe(id, val, kommentar);
        } catch (fehler) {
            if (g.offen.get(teil) === eintrag) {
                g.offen.delete(teil);
            }
            throw fehler;
        }
    }

    public beende(): void {
        this.beendet = true;
        for (const g of this.gruppen.values()) {
            clearTimeout(g.timer);
        }
        this.gruppen.clear();
    }

    // Nach „aus“ darf keine ältere Helligkeit oder Farbe die Lampe wieder einschalten, und umgekehrt kein älteres „aus“ sie
    // wieder ausschalten. Farbe und Lichtfarbe ersetzen einander.
    private verwirfUeberholtes(g: Gruppe, teil: string, val: Wert): void {
        g.offen.delete(teil);
        if (teil === 'state') {
            if (val !== true) {
                g.offen.clear();
            }
            return;
        }
        if (g.offen.get('state')?.val === false) {
            g.offen.delete('state');
        }
        if (teil !== 'brightness') {
            g.offen.delete(teil === 'color' ? 'colortemp' : 'color');
        }
    }

    private plane(gruppe: string, g: Gruppe): void {
        clearTimeout(g.timer);
        g.timer = setTimeout(() => {
            this.pruefe(gruppe, g).catch(() => this.log.warn(`${gruppe}: Nachsenden fehlgeschlagen`));
        }, this.pauseMs);
    }

    private async pruefe(gruppe: string, g: Gruppe): Promise<void> {
        const stand = await this.quelle.lies(TEILE.map(t => `${gruppe}.${t}`));
        const an = stand[`${gruppe}.state`];
        for (const [teil, o] of [...g.offen]) {
            // Während des Lesens oder Schreibens kann ein neuer Wert gekommen sein
            if (this.beendet || g.offen.get(teil) !== o) {
                continue;
            }
            const s = stand[`${gruppe}.${teil}`];
            const bestaetigt = !s || s.ack || s.val !== o.val || s.c !== o.kommentar;
            const inzwischenAus = teil !== 'state' && an?.val === false && an.ts > o.seit;
            if (bestaetigt || inzwischenAus || o.versuche >= VERSUCHE) {
                g.offen.delete(teil);
                continue;
            }
            o.versuche++;
            this.log.debug(`${gruppe}.${teil}: nicht bestätigt, Versuch ${o.versuche + 1}`);
            await this.quelle.schreibe(`${gruppe}.${teil}`, o.val, o.kommentar);
        }
        if (this.beendet) {
            return;
        }
        if (g.offen.size > 0) {
            this.plane(gruppe, g);
        } else if (this.gruppen.get(gruppe) === g) {
            clearTimeout(g.timer);
            this.gruppen.delete(gruppe);
        }
    }
}
