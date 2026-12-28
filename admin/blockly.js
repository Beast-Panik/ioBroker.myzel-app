/* Blöcke von myzel-app für den Skript-Adapter, geladen über common.blockly in io-package.json.
 *
 * Senden:    Hinweis an eine oder alle Apps
 * Auslöser:  Ereignis einer App, Zone betreten oder verlassen, Benachrichtigung vom Handy
 * Werte:     Angabe aus dem Auslöser, Wert einer App, Zustand einer App, App in Zone
 *
 * Alles läuft über die Datenpunkte unter apps.<id>. Namen von Apps und Zonen stehen in info.uebersicht, weil der Editor
 * keine Objekte auflisten kann. */
'use strict';

(function () {
    const Blockly = window.Blockly;
    if (!Blockly) {
        return;
    }
    const JS = Blockly.JavaScript;
    const FARBE = 160;
    const ALLE = '*';
    const rang = window.javascript?.Order ?? {};
    const ATOMAR = rang.ATOMIC ?? JS.ORDER_ATOMIC ?? 0;
    const OHNE = rang.NONE ?? JS.ORDER_NONE ?? 99;

    const TEXTE = {
        MyzelApp: ['Myzel App', 'Myzel App'],
        myzel_app_senden: ['Send notice to', 'Hinweis senden an'],
        myzel_app_text: ['text', 'Text'],
        myzel_app_titel: ['title (optional)', 'Titel (freiwillig)'],
        myzel_app_wichtigkeit: ['importance', 'Wichtigkeit'],
        myzel_app_normal: ['normal', 'normal'],
        myzel_app_hoch: ['high', 'hoch'],
        myzel_app_wenn: ['when app', 'wenn App'],
        myzel_app_app: ['app', 'App'],
        myzel_app_alle: ['all apps', 'alle Apps'],
        myzel_app_eine: ['any app', 'irgendeine App'],
        myzel_app_zone: ['zone', 'Zone'],
        myzel_app_jede_zone: ['any zone', 'irgendeine Zone'],
        myzel_app_keine: ['(none yet)', '(noch keine)'],
        myzel_app_unbekannt: ['(removed)', '(entfernt)'],
        myzel_app_betritt: ['enters', 'betritt'],
        myzel_app_verlaesst: ['leaves', 'verlässt'],
        myzel_app_wechselt: ['enters or leaves', 'betritt oder verlässt'],
        myzel_app_meldung: ['receives a notification from', 'eine Benachrichtigung bekommt von'],
        myzel_app_meldung_leer: ['(name or package, empty: all)', '(Name oder Paket, leer: alle)'],
        myzel_app_ausloeser: ['trigger:', 'Auslöser:'],
        myzel_app_wert: ['value', 'Wert'],
        myzel_app_von: ['of', 'von'],
        myzel_app_ist: ['is', 'ist'],
        myzel_app_in_zone: ['is in zone', 'ist in Zone'],
        myzel_app_e_online: ['connects', 'sich verbindet'],
        myzel_app_e_offline: ['disconnects', 'die Verbindung verliert'],
        myzel_app_e_da: ['comes home (home network)', 'nach Hause kommt (Heimnetz)'],
        myzel_app_e_weg: ['leaves home (home network)', 'das Haus verlässt (Heimnetz)'],
        myzel_app_e_laedt: ['starts charging', 'anfängt zu laden'],
        myzel_app_e_laedt_nicht: ['stops charging', 'aufhört zu laden'],
        myzel_app_e_akku: ['reports a new battery level', 'einen neuen Akkustand meldet'],
        myzel_app_e_klingelt: ['rings', 'klingelt'],
        myzel_app_e_gespraech: ['starts a call', 'ein Gespräch beginnt'],
        myzel_app_e_frei: ['ends the call', 'das Gespräch beendet'],
        myzel_app_e_angezeigt: ['has shown the notice', 'den Hinweis angezeigt hat'],
        myzel_app_e_abgelaufen: ['did not get the notice in time', 'den Hinweis nicht rechtzeitig bekam'],
        myzel_app_e_standort: ['sends a new location', 'einen neuen Standort schickt'],
        myzel_app_e_zonen_aus: ['can no longer detect zones', 'keine Zonen mehr erkennt'],
        myzel_app_e_zonen_an: ['detects zones again', 'wieder Zonen erkennt'],
        myzel_app_a_app: ['name of the app', 'Name der App'],
        myzel_app_a_id: ['ID of the app', 'ID der App'],
        myzel_app_a_wert: ['new value', 'neuer Wert'],
        myzel_app_a_zone: ['zone: name', 'Zone: Name'],
        myzel_app_a_betreten: ['zone: entered (true/false)', 'Zone: betreten (wahr/falsch)'],
        myzel_app_a_titel: ['notification: title', 'Benachrichtigung: Titel'],
        myzel_app_a_text: ['notification: text', 'Benachrichtigung: Text'],
        myzel_app_a_von: ['notification: from app', 'Benachrichtigung: von App'],
        myzel_app_a_paket: ['notification: package', 'Benachrichtigung: Paketname'],
        myzel_app_a_zeit: ['time on the phone', 'Uhrzeit am Handy'],
        myzel_app_w_anwesend: ['present', 'Anwesend'],
        myzel_app_w_online: ['connected', 'Verbunden'],
        myzel_app_w_weg: ['connection path', 'Zugangsweg'],
        myzel_app_w_zuletzt: ['last disconnected', 'Zuletzt getrennt'],
        myzel_app_w_profil: ['profile', 'Profil'],
        myzel_app_w_akku: ['battery level', 'Akkustand'],
        myzel_app_w_laedt: ['charging', 'Lädt'],
        myzel_app_w_anruf: ['call: state', 'Anruf: Status'],
        myzel_app_w_richtung: ['call: direction', 'Anruf: Richtung'],
        myzel_app_w_nummer: ['call: number', 'Anruf: Nummer'],
        myzel_app_w_name: ['call: name', 'Anruf: Name'],
        myzel_app_w_hinweis: ['notice: state', 'Hinweis: Status'],
        myzel_app_w_zonen: ['detects zones', 'Erkennt Zonen'],
        myzel_app_w_grund: ['why no zones', 'Warum keine Zonen'],
        myzel_app_w_breite: ['location: latitude', 'Standort: Breite'],
        myzel_app_w_laenge: ['location: longitude', 'Standort: Länge'],
        myzel_app_w_genau: ['location: accuracy in m', 'Standort: Genauigkeit in m'],
        myzel_app_w_m_app: ['last notification: app', 'Letzte Benachrichtigung: App'],
        myzel_app_w_m_titel: ['last notification: title', 'Letzte Benachrichtigung: Titel'],
        myzel_app_w_m_text: ['last notification: text', 'Letzte Benachrichtigung: Text'],
        myzel_app_z_da: ['at home (home network)', 'zu Hause (Heimnetz)'],
        myzel_app_z_online: ['connected', 'verbunden'],
        myzel_app_z_laedt: ['charging', 'am Laden'],
        myzel_app_z_anruf: ['in a call', 'im Gespräch'],
        myzel_app_t_hinweis: [
            'Shows a notification on the phone. If the app is not connected, the adapter delivers it later, up to the time limit in the settings.',
            'Zeigt eine Benachrichtigung auf dem Handy. Ist die App nicht verbunden, liefert der Adapter sie nach, bis zur Frist in den Einstellungen.',
        ],
        myzel_app_t_ereignis: [
            'Runs the blocks inside when this happens. Battery, calls and location need to be enabled for the app in the admin.',
            'Führt die Blöcke darin aus, wenn das geschieht. Akku, Anrufe und Standort müssen für die App im Admin eingeschaltet sein.',
        ],
        myzel_app_t_zone: [
            'Runs the blocks inside when the phone enters or leaves a zone. Zones need to be enabled for the app in the admin.',
            'Führt die Blöcke darin aus, wenn das Handy eine Zone betritt oder verlässt. Zonen müssen für die App im Admin eingeschaltet sein.',
        ],
        myzel_app_t_meldung: [
            'Runs the blocks inside for notifications of other apps on the phone, such as a messenger. Needs to be enabled in the admin and selected on the phone.',
            'Führt die Blöcke darin aus, wenn eine andere App auf dem Handy etwas meldet, etwa ein Messenger. Muss im Admin eingeschaltet und am Handy ausgewählt sein.',
        ],
        myzel_app_t_ausloeser: [
            'Details of what triggered the block. Only inside a "when" block of Myzel App; what does not apply is empty.',
            'Angaben zu dem, was ausgelöst hat. Nur in einem „wenn“-Block von Myzel App; was nicht passt, ist leer.',
        ],
        myzel_app_t_wert: ['Current value of an app.', 'Aktueller Wert einer App.'],
        myzel_app_t_ist: [
            'True if this applies to the app, or to at least one.',
            'Wahr, wenn das auf die App zutrifft, bei „irgendeine“ auf mindestens eine.',
        ],
        myzel_app_t_in_zone: ['True while the phone is in the zone.', 'Wahr, solange das Handy in der Zone ist.'],
    };
    for (const [k, [en, de]] of Object.entries(TEXTE)) {
        Blockly.Words[k] = { en, de };
    }
    const tr = k => {
        const w = Blockly.Words[k];
        return w?.[window.systemLang] ?? w?.en ?? k;
    };

    Blockly.CustomBlocks = Blockly.CustomBlocks || [];
    if (!Blockly.CustomBlocks.includes('MyzelApp')) {
        Blockly.CustomBlocks.push('MyzelApp');
    }
    Blockly.MyzelApp = { HUE: FARBE, blocks: {} };

    // ---------- Apps und Zonen zur Auswahl ----------

    const instanzen = () => {
        const ids = Object.keys(window.main?.objects ?? {})
            .map(id => /^system\.adapter\.(myzel-app\.\d+)$/.exec(id)?.[1])
            .filter(Boolean)
            .sort();
        return ids.length > 0 ? ids : ['myzel-app.0'];
    };

    // Wert eines Eintrags: Instanz und ID, etwa myzel-app.0/7abc. So braucht kein Block eine eigene Wahl der Instanz.
    const teile = wahl => {
        const [instanz, id] = wahl.split('/');
        return { instanz, id };
    };
    const uebersicht = { apps: [], zonen: [] };
    const geladen = new Set();
    const paare = x => (Array.isArray(x) ? x.filter(e => Array.isArray(e) && e.length === 2) : []);
    const lade = () => {
        const alle = instanzen();
        for (const instanz of alle) {
            window.main?.getState?.(`${instanz}.info.uebersicht`, (fehler, state) => {
                let j = {};
                try {
                    j = JSON.parse(state?.val || '{}') ?? {};
                } catch {
                    // bleibt leer
                }
                for (const art of ['apps', 'zonen']) {
                    uebersicht[art] = uebersicht[art].filter(e => !e[1].startsWith(`${instanz}/`));
                    for (const [name, id] of paare(j[art])) {
                        uebersicht[art].push([
                            alle.length > 1 ? `${name} (${instanz})` : String(name),
                            `${instanz}/${id}`,
                        ]);
                    }
                }
                geladen.add(instanz);
                frischeAuf();
            });
        }
    };

    // Behält auch, was (noch) nicht in der Liste steht. Sonst spränge ein gespeichertes Skript still auf die erste App,
    // solange die Namen noch unterwegs sind oder wenn eine App entfernt wurde.
    class Auswahl extends Blockly.FieldDropdown {
        doClassValidation_(wert) {
            if (typeof wert !== 'string') {
                return null;
            }
            this.gewaehlt = wert;
            this.getOptions(false);
            return wert;
        }
        showEditor_(...a) {
            lade();
            super.showEditor_(...a);
        }
        // Neue Beschriftung bei gleichem Wert, ohne das Skript als geändert zu melden
        frischeAuf() {
            this.getOptions(false);
            this.doValueUpdate_(this.getValue());
            this.forceRerender();
        }
    }

    // Ein gespeichertes Skript ist meist schon gezeichnet, wenn die Namen kommen
    const frischeAuf = () => {
        for (const flaeche of Blockly.Workspace?.getAll?.() ?? []) {
            for (const b of flaeche.getAllBlocks(false)) {
                for (const eingang of b.inputList) {
                    eingang.fieldRow.filter(f => f instanceof Auswahl).forEach(f => f.frischeAuf());
                }
            }
        }
    };
    lade();

    const liste = (art, sammel) =>
        new Auswahl(function () {
            const aus = uebersicht[art].map(e => [...e]);
            // Ohne Sammelwahl steht zuerst leer: Der Block tut dann nichts, bis jemand gewählt hat
            aus.unshift(sammel ? [tr(sammel), ALLE] : [aus.length > 0 ? '…' : tr('myzel_app_keine'), '']);
            const wahl = this?.gewaehlt;
            if (wahl && !aus.some(e => e[1] === wahl)) {
                const { instanz, id } = teile(wahl);
                aus.push([geladen.has(instanz) ? `${id} ${tr('myzel_app_unbekannt')}` : id, wahl]);
            }
            return aus;
        });

    const feste = werte => new Blockly.FieldDropdown(werte.map(([wort, wert]) => [tr(wort), wert]));

    // ---------- Erzeugter Code ----------

    const q = JSON.stringify;
    const wortlaut = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const appId = (wahl, punkt) => `${teile(wahl).instanz}.apps.${teile(wahl).id}.${punkt}`;
    // Für on(): eine feste ID oder ein Muster über alle Apps aller Instanzen
    const ziel = (wahl, punkt) =>
        wahl === ALLE ? `/^myzel-app\\.\\d+\\.apps\\.[^.]+\\.${wortlaut(punkt)}$/` : q(appId(wahl, punkt));
    const selektor = punkt => `$(${q(`state[id=myzel-app.*.apps.*.${punkt}]`)})`;
    // Fehlt ein Datenpunkt, weil die Datenart aus ist, soll das Skript weder abbrechen noch warnen
    const wertVon = id => `(existsState(${id}) ? getState(${id}).val : null)`;
    const kommentar = f => {
        const t = (f?.getText?.() ?? '').replace(/\*\//g, '');
        return t ? ` /* ${t} */` : '';
    };

    // Eigene Variablen des Nutzers dürfen nicht genauso heißen
    JS.addReservedWords?.('myzel,myzelTeile,myzelObjekt,myzelName,myzelDaten,myzelHinweis');

    const erzeuge = (typ, f) => {
        (JS.forBlock ?? JS)[typ] = f;
    };

    // Was die Auslöser gemeinsam haben: das Objekt myzel mit den Angaben für den Block „Auslöser“
    const beginn =
        "  const myzelTeile = obj.id.split('.');\n" +
        "  const myzelObjekt = getObject(myzelTeile.slice(0, 4).join('.'));\n" +
        '  const myzelName = myzelObjekt && myzelObjekt.common && myzelObjekt.common.name;\n' +
        "  const myzel = { id: myzelTeile[3], app: typeof myzelName === 'string' ? myzelName : myzelTeile[3], wert: obj.state.val, zeit: obj.state.ts };\n";
    const ausJson =
        '  let myzelDaten;\n  try { myzelDaten = JSON.parse(obj.state.val); } catch (e) { return; }\n  if (!myzelDaten) return;\n';

    const block = (typ, init, tooltip, xml, code) => {
        Blockly.MyzelApp.blocks[typ] = `<block type="${typ}">${xml}</block>`;
        Blockly.Blocks[typ] = {
            init() {
                init(this);
                this.setColour(FARBE);
                this.setTooltip(tr(tooltip));
            },
        };
        erzeuge(typ, code);
    };
    const textschatten = (name, text) =>
        `<value name="${name}"><shadow type="text"><field name="TEXT">${text}</field></shadow></value>`;
    const anweisung = b => {
        b.setPreviousStatement(true, null);
        b.setNextStatement(true, null);
    };

    block(
        'myzel_app_hinweis',
        b => {
            b.appendDummyInput('KOPF')
                .appendField(tr('myzel_app_senden'))
                .appendField(liste('apps', 'myzel_app_alle'), 'APP');
            b.appendValueInput('TEXT').appendField(tr('myzel_app_text'));
            b.appendValueInput('TITEL').appendField(tr('myzel_app_titel'));
            b.appendDummyInput('FUSS')
                .appendField(tr('myzel_app_wichtigkeit'))
                .appendField(
                    feste([
                        ['myzel_app_normal', 'normal'],
                        ['myzel_app_hoch', 'hoch'],
                    ]),
                    'WICHTIGKEIT',
                );
            b.setInputsInline(false);
            anweisung(b);
        },
        'myzel_app_t_hinweis',
        textschatten('TEXT', 'Hallo') + textschatten('TITEL', ''),
        b => {
            const app = b.getFieldValue('APP');
            const text = JS.valueToCode(b, 'TEXT', OHNE) || "''";
            const titel = JS.valueToCode(b, 'TITEL', OHNE) || "''";
            // Längen wie im Protokoll, sonst wiese der Adapter den ganzen Hinweis ab
            const inhalt =
                `JSON.stringify({ text: String(${text}).slice(0, 2000), ` +
                `titel: String(${titel}).slice(0, 200) || undefined, wichtigkeit: ${q(b.getFieldValue('WICHTIGKEIT'))} })`;
            return app === ALLE
                ? `{\n  const myzelHinweis = ${inhalt};\n  ${selektor('hinweis.senden')}.each((id) => { setState(id, myzelHinweis); });\n}\n`
                : `setState(${q(appId(app, 'hinweis.senden'))}${kommentar(b.getField?.('APP'))}, ${inhalt});\n`;
        },
    );

    const EREIGNISSE = {
        da: ['anwesend', 'true'],
        weg: ['anwesend', 'false'],
        online: ['online', 'true'],
        offline: ['online', 'false'],
        akku: ['akku.stand'],
        laedt: ['akku.laedt', 'true'],
        laedt_nicht: ['akku.laedt', 'false'],
        klingelt: ['anruf.status', '"klingelt"'],
        gespraech: ['anruf.status', '"gespraech"'],
        frei: ['anruf.status', '"frei"'],
        angezeigt: ['hinweis.status', '"angezeigt"'],
        abgelaufen: ['hinweis.status', '"abgelaufen"'],
        standort: ['standort.json'],
        zonen_aus: ['zonen.aktiv', 'false'],
        zonen_an: ['zonen.aktiv', 'true'],
    };
    block(
        'myzel_app_ereignis',
        b => {
            b.appendDummyInput('KOPF')
                .appendField(tr('myzel_app_wenn'))
                .appendField(liste('apps', 'myzel_app_eine'), 'APP')
                .appendField(feste(Object.keys(EREIGNISSE).map(e => [`myzel_app_e_${e}`, e])), 'EREIGNIS');
            b.appendStatementInput('TUN');
            anweisung(b);
        },
        'myzel_app_t_ereignis',
        '',
        b => {
            const [punkt, wert] = EREIGNISSE[b.getFieldValue('EREIGNIS')];
            const app = b.getFieldValue('APP');
            return (
                `on({ id: ${ziel(app, punkt)}${kommentar(b.getField?.('APP'))}, change: "ne"${wert ? `, val: ${wert}` : ''} }, async (obj) => {\n` +
                `${beginn}${JS.statementToCode(b, 'TUN')}});\n`
            );
        },
    );

    block(
        'myzel_app_zone',
        b => {
            b.appendDummyInput('KOPF')
                .appendField(tr('myzel_app_wenn'))
                .appendField(liste('apps', 'myzel_app_eine'), 'APP')
                .appendField(tr('myzel_app_zone'))
                .appendField(liste('zonen', 'myzel_app_jede_zone'), 'ZONE')
                .appendField(
                    feste([
                        ['myzel_app_betritt', 'betreten'],
                        ['myzel_app_verlaesst', 'verlassen'],
                        ['myzel_app_wechselt', ALLE],
                    ]),
                    'RICHTUNG',
                );
            b.appendStatementInput('TUN');
            anweisung(b);
        },
        'myzel_app_t_zone',
        '',
        b => {
            const zone = b.getFieldValue('ZONE');
            const richtung = b.getFieldValue('RICHTUNG');
            const { instanz, id } = teile(zone);
            const bedingungen = [
                ...(zone === ALLE ? [] : [`myzelDaten.zone !== ${q(id)}`, `!obj.id.startsWith(${q(`${instanz}.`)})`]),
                ...(richtung === ALLE ? [] : [`myzelDaten.ereignis !== ${q(richtung)}`]),
            ];
            return (
                `on({ id: ${ziel(b.getFieldValue('APP'), 'zonen.letzte')}${kommentar(b.getField?.('APP'))}, change: "ne" }, async (obj) => {\n${ausJson}${
                    bedingungen.length > 0
                        ? `  if (${bedingungen.join(' || ')}) return;${kommentar(b.getField?.('ZONE'))}\n`
                        : ''
                }${beginn}  myzel.zone = myzelDaten.name;\n  myzel.betreten = myzelDaten.ereignis === "betreten";\n  myzel.zeit = myzelDaten.zeit;\n` +
                `${JS.statementToCode(b, 'TUN')}});\n`
            );
        },
    );

    block(
        'myzel_app_meldung',
        b => {
            b.appendDummyInput('KOPF')
                .appendField(tr('myzel_app_wenn'))
                .appendField(liste('apps', 'myzel_app_eine'), 'APP')
                .appendField(tr('myzel_app_meldung'))
                .appendField(new Blockly.FieldTextInput(''), 'VON')
                .appendField(tr('myzel_app_meldung_leer'));
            b.appendStatementInput('TUN');
            anweisung(b);
        },
        'myzel_app_t_meldung',
        '',
        b => {
            const von = (b.getFieldValue('VON') ?? '').trim().toLowerCase();
            return (
                `on({ id: ${ziel(b.getFieldValue('APP'), 'benachrichtigungen.letzte.json')}${kommentar(b.getField?.('APP'))}, change: "any" }, async (obj) => {\n${ausJson}${
                    von
                        ? `  if (![myzelDaten.app, myzelDaten.paket].some((x) => String(x).toLowerCase() === ${q(von)})) return;\n`
                        : ''
                }${beginn}  myzel.titel = myzelDaten.titel;\n  myzel.text = myzelDaten.text;\n  myzel.von = myzelDaten.app;\n` +
                `  myzel.paket = myzelDaten.paket;\n  myzel.zeit = myzelDaten.zeit;\n${JS.statementToCode(b, 'TUN')}});\n`
            );
        },
    );

    block(
        'myzel_app_ausloeser',
        b => {
            b.appendDummyInput()
                .appendField(tr('myzel_app_ausloeser'))
                .appendField(
                    feste(
                        ['app', 'id', 'wert', 'zeit', 'zone', 'betreten', 'titel', 'text', 'von', 'paket'].map(a => [
                            `myzel_app_a_${a}`,
                            a,
                        ]),
                    ),
                    'ANGABE',
                );
            b.setOutput(true, null);
        },
        'myzel_app_t_ausloeser',
        '',
        // Außerhalb eines Auslösers gibt es myzel nicht; leer statt Abbruch des ganzen Skripts
        b => [`(typeof myzel === "undefined" ? "" : myzel.${b.getFieldValue('ANGABE')} ?? "")`, ATOMAR],
    );

    const WERTE = {
        anwesend: 'anwesend',
        online: 'online',
        weg: 'weg',
        zuletzt: 'zuletzt',
        profil: 'profil',
        akku: 'akku.stand',
        laedt: 'akku.laedt',
        anruf: 'anruf.status',
        richtung: 'anruf.richtung',
        nummer: 'anruf.nummer',
        name: 'anruf.name',
        hinweis: 'hinweis.status',
        zonen: 'zonen.aktiv',
        grund: 'zonen.grund',
        breite: 'standort.breite',
        laenge: 'standort.laenge',
        genau: 'standort.genauigkeit',
        m_app: 'benachrichtigungen.letzte.app',
        m_titel: 'benachrichtigungen.letzte.titel',
        m_text: 'benachrichtigungen.letzte.text',
    };
    block(
        'myzel_app_wert',
        b => {
            b.appendDummyInput()
                .appendField(tr('myzel_app_wert'))
                .appendField(feste(Object.keys(WERTE).map(w => [`myzel_app_w_${w}`, w])), 'WERT')
                .appendField(tr('myzel_app_von'))
                .appendField(liste('apps'), 'APP');
            b.setOutput(true, null);
        },
        'myzel_app_t_wert',
        '',
        b => {
            const app = b.getFieldValue('APP');
            return [app ? wertVon(q(appId(app, WERTE[b.getFieldValue('WERT')]))) : 'null', ATOMAR];
        },
    );

    // Bei „irgendeine App“ genügt eine
    const trifftZu = (app, punkt, soll) =>
        app === ALLE
            ? `Array.from(${selektor(punkt)}).some((id) => getState(id).val === ${soll})`
            : `${wertVon(q(appId(app, punkt)))} === ${soll}`;

    const ZUSTAENDE = {
        da: ['anwesend', 'true'],
        online: ['online', 'true'],
        laedt: ['akku.laedt', 'true'],
        anruf: ['anruf.status', '"gespraech"'],
    };
    block(
        'myzel_app_ist',
        b => {
            b.appendDummyInput()
                .appendField(liste('apps', 'myzel_app_eine'), 'APP')
                .appendField(tr('myzel_app_ist'))
                .appendField(feste(Object.keys(ZUSTAENDE).map(z => [`myzel_app_z_${z}`, z])), 'ZUSTAND');
            b.setOutput(true, 'Boolean');
        },
        'myzel_app_t_ist',
        '',
        b => [`(${trifftZu(b.getFieldValue('APP'), ...ZUSTAENDE[b.getFieldValue('ZUSTAND')])})`, ATOMAR],
    );

    block(
        'myzel_app_in_zone',
        b => {
            b.appendDummyInput()
                .appendField(liste('apps', 'myzel_app_eine'), 'APP')
                .appendField(tr('myzel_app_in_zone'))
                .appendField(liste('zonen'), 'ZONE');
            b.setOutput(true, 'Boolean');
        },
        'myzel_app_t_in_zone',
        '',
        b => {
            const zone = b.getFieldValue('ZONE');
            return [
                zone ? `(${trifftZu(b.getFieldValue('APP'), `zonen.${teile(zone).id}`, 'true')})` : 'false',
                ATOMAR,
            ];
        },
    );
})();
