import type { Codeanfrage, Codekopplung as BasisCodekopplung } from '../basis/codekopplung';
import type { Kopplung as BasisKopplung, Kopplungsanfrage as BasisKopplungsanfrage } from '../basis/kopplung';

// Anmeldung der App; die allgemeinen Teile stehen in basis/anmeldung.ts.
export interface Geraet {
    android: string;
    appVersion: string;
}

export interface Hallo {
    t: 'hallo';
    v: number;
    app: string;
    zugang: string;
    geraet: Geraet;
}

export interface Koppeln {
    t: 'koppeln';
    v: number;
    geheimnis: string;
    name: string;
    geraet: Geraet;
}

// Ein Fernseher, der mit Code koppelt (KONZEPT-TV.md, Abschnitt 6)
export interface Fernsehanfrage {
    t: 'anfrage';
    v: number;
    art: 'fernseher';
    zusage: string;
    name: string;
    geraet: Geraet;
}

export type Codekopplung = BasisCodekopplung<Fernsehanfrage>;
export type Fernsehkopplung = Codeanfrage<Fernsehanfrage>;
export const CODE_KONTEXT = 'myzel-app/kopplung/v1';

export type Kopplung = BasisKopplung<Koppeln>;
export type Kopplungsanfrage = BasisKopplungsanfrage<Koppeln>;

export const GEGENSTELLE = { name: 'App', genitiv: 'der App' };
