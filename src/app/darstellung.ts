// Wie die App auf einem Fernseher aussieht (design/tv-themes.html). Gewählt wird je Fernseher im Gerätemanager; die App
// selbst hat dafür keinen Schalter.
export const DARSTELLUNG_SEIT = 12;

export const THEMEN = ['mitternacht', 'kupfer', 'neon', 'spektrum'] as const;

// auto: hell, solange es draußen Tag ist
export const HELLIGKEITEN = ['dunkel', 'hell', 'auto'] as const;

export interface Darstellung {
    thema: (typeof THEMEN)[number];
    helligkeit: (typeof HELLIGKEITEN)[number];
}

// Fehlendes und Unbekanntes gilt als Voreinstellung: Ein verstelltes Aussehen macht keine App kaputt
export function alsDarstellung(roh: unknown): Darstellung {
    const n = (typeof roh === 'object' && roh !== null ? roh : {}) as Record<string, unknown>;
    return {
        thema: THEMEN.find(t => t === n.thema) ?? 'mitternacht',
        helligkeit: HELLIGKEITEN.find(h => h === n.helligkeit) ?? 'dunkel',
    };
}
