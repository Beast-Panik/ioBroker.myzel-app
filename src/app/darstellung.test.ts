import { expect } from 'chai';
import schema from '../../protokoll/v1/adapter-an-app.schema.json';
import { HELLIGKEITEN, THEMEN, alsDarstellung } from './darstellung';

describe('Darstellung', () => {
    it('Unbekanntes und Fehlendes gilt als Voreinstellung, weitere Felder fallen weg', () => {
        const vorgabe = { thema: 'mitternacht', helligkeit: 'dunkel' };
        for (const roh of [undefined, null, 'neon', 7, [], {}, { thema: 'x', helligkeit: 1 }]) {
            expect(alsDarstellung(roh), JSON.stringify(roh)).to.deep.equal(vorgabe);
        }
        expect(alsDarstellung({ thema: 'neon', helligkeit: 'auto', mehr: 1 })).to.deep.equal({
            thema: 'neon',
            helligkeit: 'auto',
        });
    });

    it('kennt dieselben Werte wie das Schema', () => {
        const teile = schema.$defs.rechteInhalt.properties.darstellung.properties;
        expect(teile.thema.enum).to.deep.equal(THEMEN);
        expect(teile.helligkeit.enum).to.deep.equal(HELLIGKEITEN);
    });
});
