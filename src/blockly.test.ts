// Lädt admin/blockly.js mit einer nachgebauten Blockly-Oberfläche und führt den erzeugten Code mit nachgebauten
// Funktionen des Skript-Adapters aus.
import { expect } from 'chai';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { alsHinweis } from './app/hinweise';

const quelltext = readFileSync(join(__dirname, '../admin/blockly.js'), 'utf8');
const ioPaket = JSON.parse(readFileSync(join(__dirname, '../io-package.json'), 'utf8'));
const APP = 'myzel-app.0/abcdefgh';
const APPS = 'myzel-app.0.apps.';

class Auswahlfeld {
    public wert?: string;
    public constructor(private readonly quelle: string[][] | ((this: Auswahlfeld) => string[][])) {}
    public getOptions(): string[][] {
        return typeof this.quelle === 'function' ? this.quelle.call(this) : this.quelle;
    }
    public doClassValidation_(w: string): string | null {
        return this.getOptions().some(o => o[1] === w) ? w : null;
    }
    public setValue(w: string): void {
        const neu = this.doClassValidation_(w);
        if (neu !== null) {
            this.wert = neu;
        }
    }
    public getValue(): string {
        return this.wert ?? this.getOptions()[0][1];
    }
    public getText(): string {
        return this.getOptions().find(o => o[1] === this.getValue())?.[0] ?? '';
    }
}

class Textfeld {
    public constructor(public wert: string) {}
    public setValue(w: string): void {
        this.wert = w;
    }
    public getValue(): string {
        return this.wert;
    }
}

type Feld = Auswahlfeld | Textfeld;

// Nimmt alles an, was init eines Blocks aufruft, und merkt sich die Felder
class Block {
    public felder: Record<string, Feld> = {};
    public tooltip = '';
    public worte: string[] = [];
    public werte: Record<string, string> = {};
    public tun = '';
    private eingang(): object {
        const e = {
            appendField: (f: string | Feld, name?: string) => {
                if (typeof f === 'string') {
                    this.worte.push(f);
                } else {
                    this.felder[name!] = f;
                }
                return e;
            },
        };
        return e;
    }
    public appendDummyInput = (): object => this.eingang();
    public appendValueInput = (): object => this.eingang();
    public appendStatementInput = (): object => this.eingang();
    public setInputsInline = (): void => undefined;
    public setPreviousStatement = (): void => undefined;
    public setNextStatement = (): void => undefined;
    public setOutput = (): void => undefined;
    public setColour = (): void => undefined;
    public setTooltip = (t: string): void => void (this.tooltip = t);
    public getField = (name: string): Feld => this.felder[name];
    public getFieldValue = (name: string): string => this.felder[name].getValue();
}

interface Oberflaeche {
    Blockly: any;
    block: (typ: string, felder?: Record<string, string>, rest?: Partial<Block>) => Block;
    code: (typ: string, felder?: Record<string, string>, rest?: Partial<Block>) => any;
}

interface Lauf {
    ausloeser: { muster: any; tu: (obj: unknown) => Promise<void> }[];
    gesetzt: [string, string][];
    ausgabe: unknown[];
    melde: (id: string, val: unknown) => Promise<void>;
    ergebnis: unknown;
}

function lade(
    sprache = 'de',
    uebersicht: unknown = { apps: [['Handy', 'abcdefgh']], zonen: [['Zuhause', 'zuhause']] },
): Oberflaeche {
    const js: any = {
        forBlock: {},
        valueToCode: (b: Block, name: string) => b.werte[name] ?? '',
        statementToCode: (b: Block) => b.tun,
    };
    const Blockly: any = {
        Words: {},
        Blocks: {},
        JavaScript: js,
        FieldDropdown: Auswahlfeld,
        FieldTextInput: Textfeld,
    };
    const main = {
        objects: { 'system.adapter.myzel-app.0': {}, 'system.adapter.admin.0': {} },
        getState: (_id: string, cb: (f: null, s: unknown) => void) =>
            cb(null, { val: typeof uebersicht === 'string' ? uebersicht : JSON.stringify(uebersicht) }),
    };
    runInNewContext(quelltext, { window: { Blockly, main, systemLang: sprache } });
    const block = (typ: string, felder: Record<string, string> = {}, rest: Partial<Block> = {}): Block => {
        const b = Object.assign(new Block(), rest);
        Blockly.Blocks[typ].init.call(b);
        for (const [name, wert] of Object.entries(felder)) {
            b.felder[name].setValue(wert);
        }
        return b;
    };
    const code = (typ: string, felder?: Record<string, string>, rest?: Partial<Block>): any =>
        js.forBlock[typ](block(typ, felder, rest));
    return { Blockly, block, code };
}

// Die Funktionen, die der erzeugte Code im Skript-Adapter aufruft
function skript(code: string, zustaende: Record<string, unknown> = {}): Lauf {
    const ausloeser: { muster: any; tu: (obj: unknown) => Promise<void> }[] = [];
    const gesetzt: [string, string][] = [];
    const ausgabe: unknown[] = [];
    const ergebnis = runInNewContext(code, {
        on: (muster: unknown, tu: (obj: unknown) => Promise<void>) => ausloeser.push({ muster, tu }),
        setState: (id: string, wert: string) => gesetzt.push([id, wert]),
        getState: (id: string) => ({ val: zustaende[id] }),
        existsState: (id: string) => id in zustaende,
        getObject: (id: string) => (id === `${APPS}abcdefgh` ? { common: { name: 'Handy' } } : null),
        $: (selektor: string) => {
            const muster = /^state\[id=(.*)\]$/.exec(selektor)![1];
            const re = new RegExp(`^${muster.replace(/\./g, '\\.').replace(/\*/g, '.*')}$`);
            const ids = Object.keys(zustaende).filter(id => re.test(id));
            return {
                each: (f: (id: string) => void) => ids.forEach(id => f(id)),
                [Symbol.iterator]: () => ids.values(),
            };
        },
        ausgabe: (...w: unknown[]) => ausgabe.push(...w),
    });
    const melde = (id: string, val: unknown): Promise<void> => ausloeser[0].tu({ id, state: { val, ts: 5 } });
    return { ausloeser, gesetzt, ausgabe, melde, ergebnis };
}

const { Blockly, block, code } = lade();
const angabe = (a: string): string => code('myzel_app_ausloeser', { ANGABE: a })[0];
const typen = Object.keys(Blockly.MyzelApp.blocks);

describe('Blockly', () => {
    it('ist im Paket angemeldet, samt Datenpunkt für die Namen', () => {
        expect(ioPaket.common.blockly).to.equal(true);
        expect(ioPaket.instanceObjects.map((o: { _id: string }) => o._id)).to.include('info.uebersicht');
        expect([...Blockly.CustomBlocks]).to.deep.equal(['MyzelApp']);
    });

    it('hat zu jedem Block Aussehen, Code und Eintrag in der Leiste, in beiden Sprachen', () => {
        expect(typen).to.have.length(8);
        for (const sprache of ['de', 'en', 'fr']) {
            const l = lade(sprache);
            for (const typ of typen) {
                const b = l.block(typ);
                expect(b.tooltip, typ).to.match(/\s/);
                const auswahl = Object.values(b.felder).flatMap(f =>
                    f instanceof Auswahlfeld ? f.getOptions().map(o => o[0]) : [],
                );
                expect([...b.worte, ...auswahl].join(' '), typ).not.to.contain('myzel_app_');
                expect(l.code(typ), typ).not.to.equal(undefined);
            }
        }
    });

    it('erzeugt für jede Wahl in jeder Liste gültigen Code', () => {
        for (const typ of typen) {
            for (const [name, feld] of Object.entries(block(typ).felder)) {
                for (const [, wert] of feld instanceof Auswahlfeld ? feld.getOptions() : [['', 'x']]) {
                    const c = code(typ, { [name]: wert });
                    const text = Array.isArray(c) ? `(${c[0]})` : c;
                    expect(text, `${typ} ${name} ${wert}`).not.to.contain('undefined.');
                    expect(() => skript(text), `${typ} ${name} ${wert}`).not.to.throw();
                }
            }
        }
    });

    it('sendet Hinweise, die der Adapter annimmt', () => {
        const eine = skript(
            code(
                'myzel_app_hinweis',
                { APP, WICHTIGKEIT: 'hoch' },
                { werte: { TEXT: '\'Fenster "Bad" offen\'', TITEL: "'Achtung'" } },
            ),
        );
        expect(eine.gesetzt).to.have.length(1);
        expect(eine.gesetzt[0][0]).to.equal(`${APPS}abcdefgh.hinweis.senden`);
        expect(alsHinweis(eine.gesetzt[0][1], Date.now())).to.include({
            titel: 'Achtung',
            text: 'Fenster "Bad" offen',
            wichtigkeit: 'hoch',
        });
        const lang = skript(code('myzel_app_hinweis', { APP }, { werte: { TEXT: "'x'.repeat(5000)", TITEL: "''" } }));
        expect(alsHinweis(lang.gesetzt[0][1], Date.now())).to.have.property('text').with.length(2000);
        const zahl = skript(code('myzel_app_hinweis', { APP }, { werte: { TEXT: '21.5' } }));
        expect(alsHinweis(zahl.gesetzt[0][1], Date.now())).to.have.property('text', '21.5');
        const alle = skript(code('myzel_app_hinweis', { APP: '*' }, { werte: { TEXT: "'a'" } }), {
            [`${APPS}abcdefgh.hinweis.senden`]: '',
            [`${APPS}zyxwvuts.hinweis.senden`]: '',
            [`${APPS}zyxwvuts.hinweis.status`]: '',
        });
        expect(alle.gesetzt.map(g => g[0])).to.deep.equal([
            `${APPS}abcdefgh.hinweis.senden`,
            `${APPS}zyxwvuts.hinweis.senden`,
        ]);
    });

    it('löst bei Ereignissen einer oder aller Apps aus', async () => {
        const tun = `ausgabe(${angabe('app')}, ${angabe('id')}, ${angabe('titel')});\n`;
        const eine = skript(code('myzel_app_ereignis', { APP, EREIGNIS: 'klingelt' }, { tun }));
        expect(eine.ausloeser[0].muster).to.deep.include({
            id: `${APPS}abcdefgh.anruf.status`,
            change: 'ne',
            val: 'klingelt',
        });
        await eine.melde(`${APPS}abcdefgh.anruf.status`, 'klingelt');
        expect(eine.ausgabe).to.deep.equal(['Handy', 'abcdefgh', '']);
        const { id } = skript(code('myzel_app_ereignis', { APP: '*', EREIGNIS: 'da' })).ausloeser[0].muster;
        expect(id.test(`${APPS}abcdefgh.anwesend`)).to.equal(true);
        expect(id.test('myzel-app.1.apps.zyxwvuts.anwesend')).to.equal(true);
        expect(id.test(`${APPS}abcdefgh.zonen.anwesend`)).to.equal(false);
        expect(id.test('0_userdata.0.anwesend')).to.equal(false);
    });

    it('unterscheidet Zone und Richtung', async () => {
        const tun = `ausgabe(${angabe('zone')}, ${angabe('betreten')}, ${angabe('zeit')});\n`;
        const s = skript(
            code('myzel_app_zone', { APP: '*', ZONE: 'myzel-app.0/zuhause', RICHTUNG: 'betreten' }, { tun }),
        );
        const punkt = `${APPS}abcdefgh.zonen.letzte`;
        const wechsel = (zone: string, ereignis: string): string =>
            JSON.stringify({ zone, name: 'Zuhause', ereignis, zeit: 7 });
        await s.melde(punkt, wechsel('arbeit', 'betreten'));
        await s.melde(punkt, wechsel('zuhause', 'verlassen'));
        await s.melde('myzel-app.1.apps.zyxwvuts.zonen.letzte', wechsel('zuhause', 'betreten'));
        await s.melde(punkt, 'kaputt');
        await s.melde(punkt, 'null');
        expect(s.ausgabe).to.deep.equal([]);
        await s.melde(punkt, wechsel('zuhause', 'betreten'));
        expect(s.ausgabe).to.deep.equal(['Zuhause', true, 7]);
    });

    it('filtert Benachrichtigungen nach Name oder Paket', async () => {
        const tun = `ausgabe(${angabe('von')}, ${angabe('titel')}, ${angabe('text')});\n`;
        const inhalt = JSON.stringify({ app: 'Post', paket: 'org.post', titel: 'Neu', text: 'Brief', zeit: 7 });
        for (const [von, anzahl] of [
            ['', 1],
            ['post', 1],
            [' org.post ', 1],
            ['Bank', 0],
        ] as const) {
            const s = skript(code('myzel_app_meldung', { APP, VON: von }, { tun }));
            await s.melde(`${APPS}abcdefgh.benachrichtigungen.letzte.json`, inhalt);
            expect(s.ausgabe, von).to.deep.equal(anzahl ? ['Post', 'Neu', 'Brief'] : []);
        }
    });

    it('liest Werte und Zustände, auch wenn der Datenpunkt fehlt', () => {
        const rechne = (typ: string, felder: Record<string, string>, z = {}): unknown =>
            skript(code(typ, felder)[0], z).ergebnis;
        const akku = { [`${APPS}abcdefgh.akku.stand`]: 80 };
        expect(rechne('myzel_app_wert', { APP, WERT: 'akku' }, akku)).to.equal(80);
        expect(rechne('myzel_app_wert', { APP, WERT: 'akku' })).to.equal(null);
        expect(rechne('myzel_app_wert', { WERT: 'akku' }, akku)).to.equal(null);
        const da = { [`${APPS}abcdefgh.anwesend`]: false, [`${APPS}zyxwvuts.anwesend`]: true };
        expect(rechne('myzel_app_ist', { APP, ZUSTAND: 'da' }, da)).to.equal(false);
        expect(rechne('myzel_app_ist', { APP: '*', ZUSTAND: 'da' }, da)).to.equal(true);
        const zone = { [`${APPS}abcdefgh.zonen.zuhause`]: true };
        expect(rechne('myzel_app_in_zone', { APP, ZONE: 'myzel-app.0/zuhause' }, zone)).to.equal(true);
        expect(rechne('myzel_app_in_zone', { APP: '*', ZONE: 'myzel-app.0/zuhause' })).to.equal(false);
        expect(rechne('myzel_app_in_zone', { APP }, zone)).to.equal(false);
    });

    it('behält eine App, die nicht mehr in der Liste steht, und übersteht eine kaputte Übersicht', () => {
        expect(code('myzel_app_wert', { APP: 'myzel-app.0/entfernt', WERT: 'online' })[0]).to.contain(
            `${APPS}entfernt.online`,
        );
        for (const kaputt of ['', '{', 'null', '{"apps":5,"zonen":[1]}']) {
            expect(lade('de', kaputt).block('myzel_app_wert').getFieldValue('APP')).to.equal('');
        }
    });
});
