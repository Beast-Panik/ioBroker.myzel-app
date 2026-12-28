import { expect } from 'chai';
import { Nachsender } from './nachsenden';
import type { Wert } from './werte';

const G = 'zigbee2mqtt.0.group_2';
const PAUSE = 15;
const warte = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
const still = { debug: () => undefined, info: () => undefined, warn: () => undefined, error: () => undefined };

describe('Nachsenden', () => {
    let zustaende: Record<string, ioBroker.State>;
    let geschrieben: string[];
    // Der Stick lehnt so viele Befehle ab, bevor er wieder annimmt
    let belegt: number;
    let nach: Nachsender;

    const setze = (id: string, val: Wert, ack: boolean, c = 'App a'): void => {
        const jetzt = Date.now();
        zustaende[id] = { val, ack, ts: jetzt, lc: jetzt, from: 'x', c };
    };

    beforeEach(() => {
        zustaende = {};
        geschrieben = [];
        belegt = 0;
        nach = new Nachsender(
            {
                lies: ids => Promise.resolve(Object.fromEntries(ids.map(i => [i, zustaende[i]]))),
                schreibe: (id, val, c) => {
                    geschrieben.push(`${id.split('.').pop()}=${val}`);
                    setze(id, val, belegt-- <= 0, c);
                    return Promise.resolve();
                },
            },
            still,
            PAUSE,
        );
    });
    afterEach(() => nach.beende());

    it('schreibt einmal, wenn die Gruppe bestätigt', async () => {
        await nach.schreibe(`${G}.brightness`, 40, 'App a');
        await warte(PAUSE * 4);
        expect(geschrieben).to.deep.equal(['brightness=40']);
    });

    it('sendet den letzten Wert nach, bis die Gruppe bestätigt', async () => {
        belegt = 3;
        await nach.schreibe(`${G}.brightness`, 40, 'App a');
        await nach.schreibe(`${G}.brightness`, 30, 'App a');
        await warte(PAUSE * 8);
        expect(geschrieben).to.deep.equal(['brightness=40', 'brightness=30', 'brightness=30', 'brightness=30']);
        expect(zustaende[`${G}.brightness`].ack).to.equal(true);
    });

    it('gibt nach fünf Wiederholungen auf', async () => {
        belegt = 99;
        await nach.schreibe(`${G}.state`, true, 'App a');
        await warte(PAUSE * 14);
        expect(geschrieben).to.have.length(6);
    });

    it('nach „aus“ kommt keine ältere Helligkeit mehr, nach neuer Helligkeit kein älteres „aus“', async () => {
        belegt = 2;
        await nach.schreibe(`${G}.brightness`, 40, 'App a');
        await nach.schreibe(`${G}.state`, false, 'App a');
        await warte(PAUSE * 5);
        expect(geschrieben).to.deep.equal(['brightness=40', 'state=false', 'state=false']);
        geschrieben = [];
        belegt = 2;
        await nach.schreibe(`${G}.state`, false, 'App a');
        await nach.schreibe(`${G}.brightness`, 50, 'App a');
        await warte(PAUSE * 5);
        expect(geschrieben).to.deep.equal(['state=false', 'brightness=50', 'brightness=50']);
    });

    it('Farbe und Lichtfarbe ersetzen einander', async () => {
        belegt = 2;
        await nach.schreibe(`${G}.color`, '#ff0000', 'App a');
        await nach.schreibe(`${G}.colortemp`, 3000, 'App a');
        await warte(PAUSE * 5);
        expect(geschrieben).to.deep.equal(['color=#ff0000', 'colortemp=3000', 'colortemp=3000']);
    });

    it('lässt los, sobald jemand anderes schreibt oder ausschaltet', async () => {
        belegt = 99;
        await nach.schreibe(`${G}.brightness`, 40, 'App a');
        setze(`${G}.brightness`, 40, false, 'Skript');
        await warte(PAUSE * 3);
        expect(geschrieben).to.have.length(1);
        await nach.schreibe(`${G}.colortemp`, 3000, 'App a');
        await warte(3);
        setze(`${G}.state`, false, true, '');
        await warte(PAUSE * 3);
        expect(geschrieben).to.have.length(2);
    });

    it('andere Datenpunkte schreibt es genau einmal, auch ohne Bestätigung', async () => {
        belegt = 99;
        for (const id of ['zigbee2mqtt.0.0x1.state', `${G}.state_toggle`, `${G}.scene_1`, 'javascript.0.x']) {
            await nach.schreibe(id, true, 'App a');
        }
        await warte(PAUSE * 4);
        expect(geschrieben).to.have.length(4);
    });

    it('sendet nach dem Beenden nichts mehr', async () => {
        belegt = 99;
        await nach.schreibe(`${G}.state`, true, 'App a');
        nach.beende();
        await warte(PAUSE * 4);
        expect(geschrieben).to.have.length(1);
    });
});
