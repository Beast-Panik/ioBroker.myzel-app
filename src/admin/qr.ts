// QR-Code nach ISO/IEC 18004, nur was der Kopplungslink braucht: Bytes, Fehlerkorrektur M, alle 40 Versionen. Selbst
// geschrieben, damit der Adapter dafür keine Abhängigkeit braucht.

// Tabelle 9 der Norm für Stufe M: Korrekturbytes je Block und Zahl der Blöcke, ab Version 1
const KORREKTUR = [
    10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28,
    28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
];
const BLOECKE = [
    1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33,
    35, 37, 38, 40, 43, 45, 47, 49,
];

const MASKEN: ((z: number, s: number) => boolean)[] = [
    (z, s) => (z + s) % 2 === 0,
    z => z % 2 === 0,
    (_z, s) => s % 3 === 0,
    (z, s) => (z + s) % 3 === 0,
    (z, s) => ((z >> 1) + Math.floor(s / 3)) % 2 === 0,
    (z, s) => ((z * s) % 2) + ((z * s) % 3) === 0,
    (z, s) => (((z * s) % 2) + ((z * s) % 3)) % 2 === 0,
    (z, s) => (((z + s) % 2) + ((z * s) % 3)) % 2 === 0,
];

// Rechnen in GF(256) mit dem Polynom 0x11d über Logarithmen
const EXP: number[] = [];
const LOG: number[] = [];
for (let i = 0, x = 1; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x = x & 0x80 ? (x << 1) ^ 0x11d : x << 1;
}
const mal = (a: number, b: number): number => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function korrekturbytes(daten: number[], anzahl: number): number[] {
    let generator = [1];
    for (let i = 0; i < anzahl; i++) {
        const neu = [...generator, 0];
        generator.forEach((g, k) => (neu[k + 1] ^= mal(g, EXP[i])));
        generator = neu;
    }
    const rest = [...daten, ...new Array<number>(anzahl).fill(0)];
    for (let i = 0; i < daten.length; i++) {
        const faktor = rest[i];
        generator.forEach((g, k) => (rest[i + k] ^= mal(g, faktor)));
    }
    return rest.slice(daten.length);
}

function ausrichtung(version: number): number[] {
    if (version === 1) {
        return [];
    }
    const anzahl = Math.floor(version / 7) + 2;
    const letzte = 4 * version + 10;
    const abstand = version === 32 ? 26 : 2 * Math.ceil((letzte - 6) / (2 * (anzahl - 1)));
    const mitten = Array.from({ length: anzahl - 1 }, (_, i) => letzte - i * abstand);
    return [6, ...mitten.reverse()];
}

// Angehängte Prüfbits eines BCH-Codes, für Format und Version
function mitPruefbits(wert: number, polynom: number, bits: number): number {
    let rest = wert << bits;
    for (let i = 31 - Math.clz32(rest); i >= bits; i--) {
        if ((rest >> i) & 1) {
            rest ^= polynom << (i - bits);
        }
    }
    return (wert << bits) | rest;
}

// Felder mit festem Muster; undefined ist frei für Daten
type Feld = boolean | undefined;

function muster(version: number): Feld[][] {
    const n = 4 * version + 17;
    const m = Array.from({ length: n }, () => new Array<Feld>(n).fill(undefined));
    for (let i = 0; i < n; i++) {
        m[6][i] = m[i][6] = i % 2 === 0;
    }
    const mitten = ausrichtung(version);
    const ende = mitten.length - 1;
    mitten.forEach((z, i) =>
        mitten.forEach((s, k) => {
            if ((i === 0 && k === 0) || (i === 0 && k === ende) || (i === ende && k === 0)) {
                return;
            }
            for (let a = -2; a <= 2; a++) {
                for (let b = -2; b <= 2; b++) {
                    m[z + a][s + b] = Math.max(Math.abs(a), Math.abs(b)) !== 1;
                }
            }
        }),
    );
    for (const [z, s] of [
        [3, 3],
        [3, n - 4],
        [n - 4, 3],
    ]) {
        for (let a = -4; a <= 4; a++) {
            for (let b = -4; b <= 4; b++) {
                if (m[z + a] && z + a >= 0 && s + b >= 0 && s + b < n) {
                    const ring = Math.max(Math.abs(a), Math.abs(b));
                    m[z + a][s + b] = ring !== 2 && ring !== 4;
                }
            }
        }
    }
    setzeFormat(m, 0);
    if (version >= 7) {
        const bits = mitPruefbits(version, 0x1f25, 12);
        for (let i = 0; i < 18; i++) {
            const a = Math.floor(i / 3);
            const b = n - 11 + (i % 3);
            m[a][b] = m[b][a] = ((bits >> i) & 1) === 1;
        }
    }
    return m;
}

// Stufe M hat im Format die Kennung 00, es bleibt die Nummer der Maske.
function setzeFormat(m: Feld[][], maske: number): void {
    const n = m.length;
    const bits = mitPruefbits(maske, 0x537, 10) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
        const an = ((bits >> i) & 1) === 1;
        // Einmal um das Muster oben links, an der Taktlinie vorbei
        if (i < 8) {
            m[i < 6 ? i : i + 1][8] = an;
            m[8][n - 1 - i] = an;
        } else {
            m[8][i === 8 ? 7 : 14 - i] = an;
            m[n - 15 + i][8] = an;
        }
    }
    m[n - 8][8] = true;
}

function datenfolge(daten: Buffer): { version: number; bytes: number[] } {
    for (let version = 1; version <= 40; version++) {
        const frei = muster(version)
            .flat()
            .filter(f => f === undefined).length;
        const gesamt = frei >> 3;
        const bloecke = BLOECKE[version - 1];
        const korrektur = KORREKTUR[version - 1];
        const platz = gesamt - bloecke * korrektur;
        const zaehlbits = version < 10 ? 8 : 16;
        if (4 + zaehlbits + 8 * daten.length > 8 * platz) {
            continue;
        }
        const bits = `0100${daten.length.toString(2).padStart(zaehlbits, '0')}${[...daten]
            .map(b => b.toString(2).padStart(8, '0'))
            .join('')}`;
        const gefuellt = bits.padEnd(Math.min(8 * platz, bits.length + 4), '0');
        const inhalt = (gefuellt.match(/.{1,8}/g) ?? []).map(b => parseInt(b.padEnd(8, '0'), 2));
        for (let i = 0; inhalt.length < platz; i++) {
            inhalt.push(i % 2 === 0 ? 0xec : 0x11);
        }
        // Die hinteren Blöcke sind ein Byte länger, wenn es nicht aufgeht.
        const kurz = Math.floor(platz / bloecke);
        const kurze = bloecke - (platz % bloecke);
        let ab = 0;
        const teile = Array.from({ length: bloecke }, (_, i) => {
            const teil = inhalt.slice(ab, ab + kurz + (i < kurze ? 0 : 1));
            ab += teil.length;
            return teil;
        });
        const pruef = teile.map(t => korrekturbytes(t, korrektur));
        const verschraenkt = (listen: number[][], laenge: number): number[] =>
            Array.from({ length: laenge }, (_, i) => listen.filter(l => i < l.length).map(l => l[i])).flat();
        return { version, bytes: [...verschraenkt(teile, kurz + 1), ...verschraenkt(pruef, korrektur)] };
    }
    throw new Error('Zu viele Daten für einen QR-Code');
}

// Je kleiner, desto leichter zu lesen: lange Folgen, Flächen, Muster wie die Ecken, ungleiche Verteilung
function strafe(m: boolean[][]): number {
    const n = m.length;
    let summe = 0;
    const zeilen = m.map(z => z.map(f => (f ? '1' : '0')).join(''));
    const spalten = m.map((_, s) => m.map(z => (z[s] ? '1' : '0')).join(''));
    for (const linie of [...zeilen, ...spalten]) {
        for (const folge of linie.match(/0{5,}|1{5,}/g) ?? []) {
            summe += folge.length - 2;
        }
        summe += 40 * (linie.match(/(?=10111010000|00001011101)/g) ?? []).length;
    }
    for (let z = 1; z < n; z++) {
        for (let s = 1; s < n; s++) {
            if (m[z][s] === m[z - 1][s] && m[z][s] === m[z][s - 1] && m[z][s] === m[z - 1][s - 1]) {
                summe += 3;
            }
        }
    }
    const dunkel = m.flat().filter(Boolean).length / (n * n);
    return summe + 10 * Math.floor(Math.abs(dunkel - 0.5) * 20);
}

/** Felder des QR-Codes, zeilenweise, true ist dunkel; ohne den hellen Rand von vier Feldern */
export function qrFelder(text: string): boolean[][] {
    const { version, bytes } = datenfolge(Buffer.from(text, 'utf8'));
    const fest = muster(version);
    const n = fest.length;
    // Paare von Spalten von rechts nach links, abwechselnd auf und ab, ohne die senkrechte Taktlinie
    const plaetze: [number, number][] = [];
    let hoch = true;
    for (let rechts = n - 1; rechts > 0; rechts -= rechts === 8 ? 3 : 2) {
        for (let i = 0; i < n; i++) {
            const z = hoch ? n - 1 - i : i;
            for (const s of [rechts, rechts - 1]) {
                if (fest[z][s] === undefined) {
                    plaetze.push([z, s]);
                }
            }
        }
        hoch = !hoch;
    }
    let beste: { felder: boolean[][]; strafe: number } | undefined;
    MASKEN.forEach((maske, nummer) => {
        const m = fest.map(z => [...z]);
        setzeFormat(m, nummer);
        plaetze.forEach(([z, s], i) => {
            const bit = i >> 3 < bytes.length && ((bytes[i >> 3] >> (7 - (i & 7))) & 1) === 1;
            m[z][s] = bit !== maske(z, s);
        });
        const felder = m as boolean[][];
        const punkte = strafe(felder);
        if (!beste || punkte < beste.strafe) {
            beste = { felder, strafe: punkte };
        }
    });
    return beste!.felder;
}

/** Als Pfad für ein SVG mit einer Einheit je Feld; der helle Rand gehört in die viewBox. */
export function qrPfad(text: string): { groesse: number; pfad: string } {
    const felder = qrFelder(text);
    const pfad = felder
        .map((zeile, z) => {
            const linie = zeile.map(f => (f ? '1' : '0')).join('');
            return [...linie.matchAll(/1+/g)].map(t => `M${t.index} ${z}h${t[0].length}v1h-${t[0].length}z`).join('');
        })
        .join('');
    return { groesse: felder.length, pfad };
}
