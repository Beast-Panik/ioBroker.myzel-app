import anApp from '../../protokoll/v1/adapter-an-app.schema.json';
import gemeinsam from '../../protokoll/v1/gemeinsam.schema.json';
import { erstellePruefer } from '../basis/schema';
import type { Katalog } from './katalog';
import { text } from './rechte';

// Der Grundriss der Wohnung: eine Datei, die im Reiter „Grundriss“ hochgeladen wird. Er liegt nur im Objekt grundriss
// dieser Instanz und geht nur an Apps der gewählten Profile.

// Ab dieser Protokollversion bekommt die App Grundriss und Verlauf des Alarms
export const GRUNDRISS_SEIT = 14;

type Punkt = [number, number];
// x, y, Breite, Höhe
type Rechteck = [number, number, number, number];

// Wie grundrissplan im Schema: Meter, Ursprung oben links, y nach unten
export interface Plan {
    breite: number;
    hoehe: number;
    raeume: { id: string; name: string; umriss: Punkt[]; ort: Punkt }[];
    aussen: Punkt[];
    waende: Rechteck[];
    tueren: { id: string; raeume: [string, string]; oeffnung: Rechteck; blatt?: [Punkt, Punkt] }[];
    fenster: Rechteck[];
}

// Was im Objekt steht. raeume und stellen nur, wo jemand selbst gewählt hat; leer heißt „keiner“. Alles andere errät
// der Adapter aus den Namen.
export interface Grundriss {
    plan: Plan;
    // Raum im Plan zu Raum in ioBroker
    raeume: Record<string, string>;
    // Name eines Melders im Reiter „Alarm“ zu „raum:<id>“ oder „tuer:<id>“
    stellen: Record<string, string>;
    // IDs der Profile, deren Apps ihn sehen
    profile: string[];
    // Vierteldrehungen im Uhrzeigersinn, 0 bis 3. plan bleibt wie in der Datei, damit eine neue Fassung gleich liegt.
    drehung: number;
}

export interface Grundrissablage {
    lies(): Promise<unknown>;
    // undefined löscht ihn
    schreibe(g: Grundriss | undefined): Promise<void>;
}

export const DRAUSSEN = 'aussen';

const pruefePlan = erstellePruefer({ $ref: `${anApp.$id}#/$defs/grundrissplan` }, [gemeinsam, anApp]);

const objekt = (w: unknown): Record<string, unknown> =>
    (w && typeof w === 'object' && !Array.isArray(w) ? w : {}) as Record<string, unknown>;
const liste = (w: unknown): unknown[] => (Array.isArray(w) ? w : []);
// Auf Zentimeter; was keine Zahl ist, lehnt danach das Schema ab
const zahl = (w: unknown): number => (typeof w === 'number' ? Math.round(w * 100) / 100 : (w as number));
const punkt = (w: unknown): Punkt => liste(w).map(zahl) as Punkt;
const rechteck = (w: unknown): Rechteck => {
    const o = objekt(w);
    return [zahl(o.x), zahl(o.y), zahl(o.breite), zahl(o.hoehe)];
};

// Prüft Verweise, die das Schema nicht kennt
function verweise(p: Plan): string[] {
    const fehler: string[] = [];
    const ids = p.raeume.map(r => r.id);
    if (new Set(ids).size < ids.length || ids.includes(DRAUSSEN)) {
        fehler.push('/raeume id doppelt oder belegt');
    }
    if (new Set(p.tueren.map(t => t.id)).size < p.tueren.length) {
        fehler.push('/tueren id doppelt');
    }
    if (p.tueren.some(t => t.raeume.some(r => r !== DRAUSSEN && !ids.includes(r)))) {
        fehler.push('/tueren verbindet einen unbekannten Raum');
    }
    return fehler;
}

function geprueft(p: Plan): Plan | string[] {
    const fehler = pruefePlan(p);
    const alle = fehler.length > 0 ? fehler : verweise(p);
    return alle.length > 0 ? alle.slice(0, 5) : p;
}

// Aus der hochgeladenen Datei; Felder, die niemand braucht, fallen weg
export function planAusDatei(roh: unknown): Plan | string[] {
    const d = objekt(roh);
    if (d.version !== 1 || d.einheit !== 'm') {
        return ['/ version 1 und einheit m erwartet'];
    }
    const waende = objekt(d.waende);
    return geprueft({
        breite: zahl(d.breite),
        hoehe: zahl(d.hoehe),
        raeume: liste(d.raeume).map(r => {
            const o = objekt(r);
            return {
                id: o.id as string,
                name: o.name as string,
                umriss: liste(o.umriss).map(punkt),
                ort: punkt(o.beschriftung),
            };
        }),
        aussen: liste(waende.aussenkante).map(punkt),
        waende: liste(waende.flaechen).map(rechteck),
        tueren: liste(d.tueren).map(t => {
            const o = objekt(t);
            return {
                id: o.id as string,
                raeume: liste(o.verbindet) as [string, string],
                oeffnung: rechteck(o.oeffnung),
                ...(o.scharnier !== undefined &&
                    o.blatt_offen !== undefined && {
                        blatt: [punkt(o.scharnier), punkt(o.blatt_offen)] as [Punkt, Punkt],
                    }),
            };
        }),
        fenster: liste(d.fenster).map(f => rechteck(objekt(f).oeffnung)),
    });
}

const texte = (w: unknown): Record<string, string> =>
    Object.fromEntries(Object.entries(objekt(w)).filter((e): e is [string, string] => typeof e[1] === 'string'));

// Aus dem Objekt; es kann von Hand geändert sein
export function alsGrundriss(roh: unknown): Grundriss | string[] {
    const o = objekt(roh);
    const plan = geprueft(objekt(o.plan) as unknown as Plan);
    return Array.isArray(plan)
        ? plan
        : {
              plan,
              raeume: texte(o.raeume),
              stellen: texte(o.stellen),
              profile: liste(o.profile).filter((p): p is string => typeof p === 'string'),
              drehung: [1, 2, 3].includes(o.drehung as number) ? (o.drehung as number) : 0,
          };
}

function viertel(p: Plan): Plan {
    const dreh = ([x, y]: Punkt): Punkt => [zahl(p.hoehe - y), x];
    const drehe = ([x, y, b, h]: Rechteck): Rechteck => [zahl(p.hoehe - y - h), x, h, b];
    return {
        breite: p.hoehe,
        hoehe: p.breite,
        raeume: p.raeume.map(r => ({ ...r, umriss: r.umriss.map(dreh), ort: dreh(r.ort) })),
        aussen: p.aussen.map(dreh),
        waende: p.waende.map(drehe),
        tueren: p.tueren.map(t => ({
            ...t,
            oeffnung: drehe(t.oeffnung),
            ...(t.blatt && { blatt: [dreh(t.blatt[0]), dreh(t.blatt[1])] as [Punkt, Punkt] }),
        })),
        fenster: p.fenster.map(drehe),
    };
}

// Der Plan, wie er liegen soll
export function gedreht(g: Grundriss): Plan {
    let plan = g.plan;
    for (let i = 0; i < g.drehung; i++) {
        plan = viertel(plan);
    }
    return plan;
}

const klein = (name: string): string => name.trim().toLocaleLowerCase();

// „Bad“ und „Badezimmer“ meinen denselben Raum; geraten wird nur, was eindeutig ist
function passend<T>(name: string, auswahl: T[], namen: (t: T) => string[]): T | undefined {
    const n = klein(name);
    const gleich = auswahl.filter(a => namen(a).some(x => klein(x) === n));
    if (gleich.length > 0) {
        return gleich.length === 1 ? gleich[0] : undefined;
    }
    const aehnlich = auswahl.filter(a =>
        namen(a).some(x => {
            const [kurz, lang] = [n, klein(x)].sort((p, q) => p.length - q.length);
            return kurz.length >= 3 && lang.startsWith(kurz);
        }),
    );
    return aehnlich.length === 1 ? aehnlich[0] : undefined;
}

const EINGANG = /eingang|haust(ü|ue)r|wohnungst(ü|ue)r|front door|entrance/i;

// Raum im Plan zu Raum in ioBroker, mit dem, was nur geraten ist
export function raumzuordnung(g: Grundriss, katalog: Katalog): Map<string, string> {
    const raeume = katalog.raeume().map(r => ({ id: r.id, name: text(r.name, katalog.sprache, r.id) }));
    const zu = new Map<string, string>();
    for (const r of g.plan.raeume) {
        const ziel = g.raeume[r.id] ?? passend(r.name, raeume, x => [x.name])?.id;
        if (ziel && raeume.some(x => x.id === ziel)) {
            zu.set(r.id, ziel);
        }
    }
    return zu;
}

export type Platz = { raum: string } | { tuer: string };

// Wo ein Melder im Plan liegt; undefined: nirgends
export function platz(g: Grundriss, name: string, katalog: Katalog): Platz | undefined {
    const gewaehlt = Object.hasOwn(g.stellen, name) ? g.stellen[name] : undefined;
    if (gewaehlt !== undefined) {
        const [art, id] = gewaehlt.split(':');
        if (art === 'raum' && g.plan.raeume.some(r => r.id === id)) {
            return { raum: id };
        }
        return art === 'tuer' && g.plan.tueren.some(t => t.id === id) ? { tuer: id } : undefined;
    }
    const nachAussen = g.plan.tueren.filter(t => t.raeume.includes(DRAUSSEN));
    if (EINGANG.test(name) && nachAussen.length === 1) {
        return { tuer: nachAussen[0].id };
    }
    const zu = raumzuordnung(g, katalog);
    const namen = new Map(katalog.raeume().map(r => [r.id, text(r.name, katalog.sprache, r.id)]));
    const raum = passend(name, g.plan.raeume, r => [r.name, namen.get(zu.get(r.id) ?? '') ?? r.name]);
    return raum && { raum: raum.id };
}

// Was die App bekommt: der Plan, je Raum mit seinem Raum in ioBroker
export function planFuer(g: Grundriss | undefined, profil: string, katalog: Katalog): object | undefined {
    if (!g?.profile.includes(profil)) {
        return undefined;
    }
    const zu = raumzuordnung(g, katalog);
    const plan = gedreht(g);
    return {
        ...plan,
        raeume: plan.raeume.map(r => ({ ...r, ...(zu.has(r.id) && { raum: zu.get(r.id) }) })),
    };
}
