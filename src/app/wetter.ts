// Wetterlage für den Kopf der Startseite. Sie kommt fertig vom Adapter myzel-displays (Deutscher Wetterdienst über
// Bright Sky); ohne ihn gibt es kein Wetter. Weiter geht nur die Lage, nicht der Ort.
export const WETTERQUELLE = 'myzel-displays.0.quellen.wetter.json';

// Ab dieser Protokollversion erfährt die App das Wetter
export const WETTER_SEIT = 10;

// Älter zeigt es der Himmel draußen besser
export const WETTER_GILT_MS = 3 * 60 * 60_000;

export const HIMMEL = [
    'klar',
    'heiter',
    'bewoelkt',
    'nebel',
    'wind',
    'regen',
    'schneeregen',
    'schnee',
    'hagel',
    'gewitter',
] as const;

export interface Wetter {
    himmel: (typeof HIMMEL)[number];
    tag: boolean;
}

// undefined: nichts Brauchbares oder veraltet. bis: Zeitpunkt, ab dem es nicht mehr gilt
export function liesWetter(
    state: ioBroker.State | null | undefined,
    jetzt: number,
): { wetter: Wetter; bis: number } | undefined {
    if (typeof state?.val !== 'string' || state.val === '') {
        return undefined;
    }
    let roh: unknown;
    try {
        roh = JSON.parse(state.val);
    } catch {
        return undefined;
    }
    if (!roh || typeof roh !== 'object') {
        return undefined;
    }
    const { himmel, tag, zeit } = roh as Record<string, unknown>;
    const lage = HIMMEL.find(h => h === himmel);
    if (!lage || typeof tag !== 'boolean' || typeof zeit !== 'number') {
        return undefined;
    }
    const bis = Math.min(zeit, jetzt) + WETTER_GILT_MS;
    return bis > jetzt ? { wetter: { himmel: lage, tag }, bis } : undefined;
}
