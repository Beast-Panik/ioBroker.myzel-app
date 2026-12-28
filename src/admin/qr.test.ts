import { expect } from 'chai';
import { createHash } from 'node:crypto';
import { qrFelder, qrPfad } from './qr';

// Ein Link wie im Betrieb, mit zwei Adressen
const LINK = `myzelapp://koppeln?v=1&a=${'a'.repeat(26)}&f=${'B'.repeat(43)}&g=${'C'.repeat(22)}&h=192.168.1.5%3A8095&h=%5Bfd00%3A%3A5%5D%3A8095`;

describe('QR-Code', () => {
    // Die Prüfsummen gehören zu Codes, die zxing fehlerfrei gelesen hat und bei gleicher Maske Feld für Feld gleich
    // erzeugt. Ändert sich eine, den Kodierer erneut gegen einen Leser prüfen.
    for (const [was, text, groesse, summe] of [
        ['Kopplungslink', LINK, 53, '0e3f90d1843a0224'],
        ['kleinster', 'myzel', 21, '7e1e3b0013f78759'],
        ['mit Versionsangabe und Umlauten', 'Küche '.repeat(20), 49, '4b09c7542f35c2fa'],
        ['größter', 'm'.repeat(2331), 177, 'c9a480af3c0991c9'],
    ] as const) {
        it(`${was}: unverändert gegenüber dem geprüften Stand`, () => {
            const felder = qrFelder(text);
            expect(felder.length).to.equal(groesse);
            const bits = felder.map(z => z.map(f => (f ? '1' : '0')).join('')).join(',');
            expect(createHash('sha256').update(bits).digest('hex').slice(0, 16)).to.equal(summe);
        });
    }

    it('lehnt ab, was in keinen Code passt', () => {
        expect(() => qrFelder('m'.repeat(2332))).to.throw('Zu viele Daten');
    });

    it('der Pfad malt genau die dunklen Felder', () => {
        const { groesse, pfad } = qrPfad(LINK);
        const gemalt = Array.from({ length: groesse }, () => new Array<boolean>(groesse).fill(false));
        for (const [, s, z, laenge] of pfad.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
            gemalt[Number(z)].fill(true, Number(s), Number(s) + Number(laenge));
        }
        expect(gemalt).to.deep.equal(qrFelder(LINK));
    });
});
