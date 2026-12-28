// Kopplungslink im QR-Code für die App
export interface Qrangaben {
    adapterId: string;
    fingerabdruck: string;
    geheimnis: string;
    adressen: string[];
}

// Format des Kopplungslinks, unabhängig von der Protokollversion: Ein neues Protokoll braucht keinen neuen Link.
export const LINKFORMAT = 1;

// Abschnitt 4 des Detailentwurfs
export function qrInhalt(q: Qrangaben): string {
    const teile = [
        ['v', String(LINKFORMAT)],
        ['a', q.adapterId],
        ['f', q.fingerabdruck],
        ['g', q.geheimnis],
        ...q.adressen.map(h => ['h', h]),
    ];
    return `myzelapp://koppeln?${teile.map(([k, w]) => `${k}=${encodeURIComponent(w)}`).join('&')}`;
}
