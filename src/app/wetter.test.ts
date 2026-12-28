import { expect } from 'chai';
import schema from '../../protokoll/v1/adapter-an-app.schema.json';
import { HIMMEL, WETTER_GILT_MS, liesWetter } from './wetter';

describe('Wetter', () => {
    const jetzt = 1_798_000_000_000;
    const state = (val: unknown): ioBroker.State =>
        ({
            val: typeof val === 'string' ? val : JSON.stringify(val),
            ack: true,
            ts: jetzt,
            lc: jetzt,
        }) as ioBroker.State;

    it('nimmt nur Lage und Tageszeit, nie den Ort', () => {
        const w = { art: 'wetter', ort: 'Irgendwo', himmel: 'regen', tag: false, zeit: jetzt - 1000, temp: 4 };
        expect(liesWetter(state(w), jetzt)).to.deep.equal({
            wetter: { himmel: 'regen', tag: false },
            bis: jetzt - 1000 + WETTER_GILT_MS,
        });
    });

    it('veraltet, unbekannt oder kaputt heißt kein Wetter', () => {
        const w = { himmel: 'klar', tag: true, zeit: jetzt };
        expect(liesWetter(state({ ...w, zeit: jetzt - WETTER_GILT_MS }), jetzt)).to.equal(undefined);
        // Eine Uhr, die vorgeht, verlängert nichts
        expect(liesWetter(state({ ...w, zeit: jetzt * 2 }), jetzt)?.bis).to.equal(jetzt + WETTER_GILT_MS);
        for (const falsch of [
            { ...w, himmel: 'unbekannt' },
            { ...w, tag: 1 },
            { himmel: 'klar', tag: true },
            'x',
            '',
            'null',
        ]) {
            expect(liesWetter(state(falsch), jetzt), JSON.stringify(falsch)).to.equal(undefined);
        }
        expect(liesWetter(null, jetzt)).to.equal(undefined);
    });

    it('kennt dieselben Lagen wie das Schema', () => {
        expect(schema.$defs.rechteInhalt.properties.wetter.properties.himmel.enum).to.deep.equal(HIMMEL);
    });
});
