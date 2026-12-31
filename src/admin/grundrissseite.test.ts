import { expect } from 'chai';
import { BEISPIELPLAN } from '../../test/beispielplan';
import { NAMESPACE, Speicherquelle } from '../../test/speicher';
import { type Grundriss, planAusDatei, planFuer } from '../app/grundriss';
import type { Ablehnung } from './eintraege';
import { Grundrissseite, type Grundrissstand } from './grundrissseite';

describe('Grundrissseite', () => {
    let quelle: Speicherquelle;
    let seite: Grundrissseite;
    let abgelegt: unknown;
    let gemeldet: (Grundriss | undefined)[];
    const still = (): undefined => undefined;

    beforeEach(() => {
        abgelegt = undefined;
        gemeldet = [];
        quelle = new Speicherquelle()
            .raum('flur', 'Flur', [])
            .raum('arbeit', { de: 'Büro', en: 'Office' }, [])
            .raum('badezimmer', 'Badezimmer', [])
            .raum('wohnen', 'Stube', [])
            .profil('familie', { name: 'Familie', raeume: [], karten: [], gesperrt: [] })
            .profil('gast', { name: 'Gast', raeume: [], karten: [], gesperrt: [] });
        quelle.katalog.sprache = 'de';
        seite = new Grundrissseite({
            namespace: NAMESPACE,
            katalog: () => quelle.katalog,
            ablage: {
                lies: () => Promise.resolve(structuredClone(abgelegt)),
                schreibe: g => {
                    abgelegt = structuredClone(g);
                    return Promise.resolve();
                },
            },
            stellen: () => ['Eingangstür', 'Badezimmer', 'Keller'],
            geaendert: g => gemeldet.push(g),
            log: { debug: still, info: still, warn: still, error: still },
        });
    });

    const frage = <T>(befehl: string, nachricht: unknown = {}): Promise<T> =>
        seite.beantworte(befehl, nachricht) as Promise<T>;
    const lade = async (datei: unknown = BEISPIELPLAN): Promise<Grundrissstand> =>
        (await frage<{ stand: Grundrissstand }>('ladeGrundriss', { datei })).stand;

    it('nennt ihre Adresse und zeigt ohne Plan nur Räume, Profile und Melder', async () => {
        expect(await frage('grundrissseite')).to.equal('adapter/myzel-app/grundriss.html?instanz=myzel-app.0');
        const stand = await frage<Grundrissstand>('grundrissstand');
        expect(stand).to.not.have.property('plan');
        expect(stand.raeume).to.have.length(4);
        expect(stand.stellen.map(s => s.platz)).to.deep.equal(['', '', '']);
    });

    it('nimmt die Datei an, rät Räume und Melder nach Namen und gibt den Plan allen Profilen', async () => {
        const stand = await lade();
        expect(stand.zuordnung).to.deep.equal({
            flur: 'enum.rooms.flur',
            buero: 'enum.rooms.arbeit',
            bad: 'enum.rooms.badezimmer',
        });
        expect(stand.stellen.map(s => s.platz)).to.deep.equal(['tuer:eingang', 'raum:bad', '']);
        expect(stand.profile.every(p => p.sieht)).to.equal(true);
        expect(stand.plan!.fenster[1]).to.deep.equal([3, 5.8, 2, 0.2]);
        expect(gemeldet).to.have.length(1);
    });

    it('merkt sich die Wahl, auch „keiner“, und behält sie bei einer neuen Fassung', async () => {
        await lade();
        await frage('stelleGrundriss', {
            raeume: { wohnzimmer: 'enum.rooms.wohnen', flur: '' },
            stellen: { Keller: 'raum:flur', Badezimmer: '' },
            profile: ['familie'],
        });
        const stand = await lade();
        expect(stand.zuordnung).to.include({ wohnzimmer: 'enum.rooms.wohnen' }).and.not.have.property('flur');
        expect(stand.stellen.map(s => s.platz)).to.deep.equal(['tuer:eingang', '', 'raum:flur']);
        expect(stand.profile.map(p => p.sieht)).to.deep.equal([true, false]);
        const g = gemeldet.at(-1);
        expect(planFuer(g, 'gast', quelle.katalog)).to.equal(undefined);
        const plan = planFuer(g, 'familie', quelle.katalog) as { raeume: { raum?: string }[] };
        expect(plan.raeume.map(r => r.raum)).to.deep.equal([
            undefined,
            'enum.rooms.arbeit',
            'enum.rooms.badezimmer',
            'enum.rooms.wohnen',
        ]);
    });

    it('lehnt unbrauchbare Dateien ab und lässt den alten Plan stehen', async () => {
        await lade();
        const vorher = structuredClone(abgelegt);
        const falsch: unknown[] = [
            null,
            [],
            { version: 2 },
            { ...BEISPIELPLAN, raeume: [] },
            { ...BEISPIELPLAN, breite: '10' },
            { ...BEISPIELPLAN, raeume: [...BEISPIELPLAN.raeume, BEISPIELPLAN.raeume[0]] },
            { ...BEISPIELPLAN, tueren: [{ ...BEISPIELPLAN.tueren[1], verbindet: ['flur', 'dach'] }] },
        ];
        for (const datei of falsch) {
            expect((await frage<Ablehnung>('ladeGrundriss', { datei })).fehler).to.equal('ungueltig');
        }
        expect(abgelegt).to.deep.equal(vorher);
        expect(planAusDatei(BEISPIELPLAN)).to.not.be.an('array');
    });

    it('dreht ihn für alle Apps weiter und behält Drehung und Zuordnung bei einer neuen Fassung', async () => {
        expect(await frage('dreheGrundriss')).to.deep.equal({ fehler: 'weg' });
        const anfang = await lade();
        const { stand } = await frage<{ stand: Grundrissstand }>('dreheGrundriss');
        const plan = stand.plan!;
        expect([plan.breite, plan.hoehe]).to.deep.equal([6, 10]);
        // Eingang rechts kommt nach unten, das Fenster unten nach links
        expect(plan.tueren[0].oeffnung).to.deep.equal([2.3, 9.8, 1, 0.2]);
        expect(plan.tueren[0].blatt).to.deep.equal([
            [3.3, 9.8],
            [3.3, 8.8],
        ]);
        expect(plan.fenster[1]).to.deep.equal([0, 3, 0.2, 2]);
        expect(plan.raeume[1].ort).to.deep.equal([4.65, 2.5]);
        expect(stand.zuordnung).to.deep.equal(anfang.zuordnung);
        expect(stand.stellen).to.deep.equal(anfang.stellen);
        expect((planFuer(gemeldet.at(-1), 'gast', quelle.katalog) as { breite: number }).breite).to.equal(6);
        expect((await lade()).plan).to.deep.equal(plan);
        await frage('stelleGrundriss', { profile: ['gast'] });
        await frage('dreheGrundriss');
        await frage('dreheGrundriss');
        const rund = await frage<{ stand: Grundrissstand }>('dreheGrundriss');
        expect(rund.stand.plan).to.deep.equal(anfang.plan);
        expect(rund.stand.profile.map(p => p.sieht)).to.deep.equal([false, true]);
    });

    it('löscht ihn; danach lässt sich nichts zuordnen', async () => {
        await lade();
        await frage('loescheGrundriss');
        expect(abgelegt).to.equal(undefined);
        expect(gemeldet.at(-1)).to.equal(undefined);
        expect(await frage('stelleGrundriss', { profile: [] })).to.deep.equal({ fehler: 'weg' });
    });
});
