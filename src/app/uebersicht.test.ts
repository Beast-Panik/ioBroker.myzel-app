import { expect } from 'chai';
import { type Uebersicht, Uebersichtspflege } from './uebersicht';

describe('Übersicht für Blockly', () => {
    const aufbau = (): {
        stand: Uebersicht;
        geschrieben: string[];
        warnungen: string[];
        pflege: Uebersichtspflege;
        fehler: { an: boolean };
    } => {
        const stand: Uebersicht = { apps: [['Handy', 'abcdefgh']], zonen: [] };
        const geschrieben: string[] = [];
        const warnungen: string[] = [];
        const fehler = { an: false };
        const nichts = (): void => undefined;
        const pflege = new Uebersichtspflege({
            lies: () => (fehler.an ? Promise.reject(new Error('weg')) : Promise.resolve(stand)),
            schreibe: json => Promise.resolve(geschrieben.push(json)),
            log: { debug: nichts, info: nichts, warn: (t: string) => void warnungen.push(t), error: nichts },
            warteMs: 5,
        });
        return { stand, geschrieben, warnungen, pflege, fehler };
    };
    const kurz = (): Promise<void> => new Promise(fertig => setTimeout(fertig, 30));

    it('schreibt nur, wenn sich etwas geändert hat', async () => {
        const { stand, geschrieben, pflege } = aufbau();
        await pflege.aktualisiere();
        await pflege.aktualisiere();
        expect(geschrieben).to.deep.equal(['{"apps":[["Handy","abcdefgh"]],"zonen":[]}']);
        stand.zonen.push(['Zuhause', 'zuhause']);
        await pflege.aktualisiere();
        expect(geschrieben).to.have.length(2);
    });

    it('fasst schnelle Änderungen zusammen und schreibt nach dem Ende nicht mehr', async () => {
        const { stand, geschrieben, pflege } = aufbau();
        pflege.geaendert();
        pflege.geaendert();
        await kurz();
        expect(geschrieben).to.have.length(1);
        stand.apps = [];
        pflege.geaendert();
        pflege.beende();
        await kurz();
        expect(geschrieben).to.have.length(1);
    });

    it('übersteht einen Fehler beim Lesen', async () => {
        const { geschrieben, warnungen, pflege, fehler } = aufbau();
        fehler.an = true;
        await pflege.aktualisiere();
        fehler.an = false;
        await pflege.aktualisiere();
        expect(warnungen).to.have.length(1);
        expect(geschrieben).to.have.length(1);
    });
});
